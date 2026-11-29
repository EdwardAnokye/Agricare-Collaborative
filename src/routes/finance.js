const express = require('express');
const { getDb, withTransaction } = require('../db/database');
const { requireAuth, requireRole } = require('../middleware/auth');
const { logAudit, logCaseActivity, createNotification } = require('../services/auditService');

const router = express.Router();

function getFinanceRecords(db, { userRole, userId, search = '', status = 'All' } = {}) {
  let sql = `
    SELECT c.id AS case_id, c.case_ref AS id, c.created_at,
           b.id AS business_id, b.business_name AS business, b.owner_user_id,
           s.name AS service,
           COALESCE(chg.service_charge, 0) AS charge,
           COALESCE(chg.processing_fee, 0) AS processing,
           COALESCE(chg.amount, c.fee_total_shown) AS total_amount,
           chg.id AS charge_transaction_id,
           pay.id AS transaction_id,
           pay.payment_method AS method,
           substr(pay.recorded_at, 1, 10) AS date,
           rct.receipt_no AS receipt,
           CASE WHEN pay.id IS NOT NULL THEN 'Paid' ELSE 'Pending' END AS status
    FROM cases c
    JOIN businesses b ON b.id = c.business_id
    JOIN services s ON s.id = c.service_id
    LEFT JOIN fee_transactions chg ON chg.id = (
      SELECT ft1.id FROM fee_transactions ft1
      WHERE ft1.case_id = c.id AND ft1.txn_type = 'charge'
      ORDER BY ft1.id DESC LIMIT 1
    )
    LEFT JOIN fee_transactions pay ON pay.id = (
      SELECT ft2.id FROM fee_transactions ft2
      WHERE ft2.case_id = c.id
        AND ft2.txn_type = 'payment'
        AND NOT EXISTS (
          SELECT 1 FROM fee_transactions rev
          WHERE rev.txn_type = 'reversal' AND rev.reverses_transaction_id = ft2.id
        )
      ORDER BY ft2.id DESC LIMIT 1
    )
    LEFT JOIN receipts rct ON rct.transaction_id = pay.id
    WHERE 1=1
  `;
  const params = [];

  if (userRole === 'entrepreneur') {
    sql += ' AND b.owner_user_id = ?';
    params.push(userId);
  }

  sql += ' ORDER BY CASE WHEN pay.id IS NULL THEN 0 ELSE 1 END, c.created_at DESC';
  let records = db.prepare(sql).all(...params);

  // If a case has no charge row yet, split fee_total_shown using active service_fees
  records = records.map((r) => {
    const total = Number(r.total_amount || 0);
    let charge = Number(r.charge || 0);
    let processing = Number(r.processing || 0);
    if (charge === 0 && processing === 0 && total > 0) {
      charge = 50;
      processing = Math.max(0, total - 50);
    }
    return {
      ...r,
      charge,
      processing,
      total: charge + processing
    };
  });

  if (search && String(search).trim()) {
    const words = String(search).trim().toLowerCase().split(/\s+/);
    records = records.filter((r) => {
      const hay = [r.id, r.business, r.service, r.status, r.receipt || '', r.method || '', r.date || '']
        .join(' ')
        .toLowerCase();
      return words.every((w) => hay.includes(w));
    });
  }

  if (status && status !== 'All' && status !== 'all') {
    records = records.filter((r) => r.status.toLowerCase() === String(status).toLowerCase());
  }

  return records;
}

// List fee & payment records (NFR-01: entrepreneur, adviser, finance, programme_manager, director)
router.get(
  '/fees',
  requireAuth,
  requireRole('entrepreneur', 'adviser', 'finance', 'programme_manager', 'director'),
  (req, res) => {
    const db = getDb();
    const { search = '', status = 'All' } = req.query;
    const allRecords = getFinanceRecords(db, {
      userRole: req.user.role,
      userId: req.user.id
    });
    const filteredRecords = getFinanceRecords(db, {
      userRole: req.user.role,
      userId: req.user.id,
      search,
      status
    });

    const paid = allRecords.filter((r) => r.status === 'Paid');
    const pending = allRecords.filter((r) => r.status === 'Pending');

    return res.json({
      summary: {
        totalCollected: paid.reduce((s, r) => s + r.total, 0),
        pendingAmount: pending.reduce((s, r) => s + r.total, 0),
        issuedReceipts: paid.length,
        outstandingCount: pending.length
      },
      records: filteredRecords
    });
  }
);

// FR-07 & FR-08: Record payment & issue unique receipt (finance staff only; advisers blocked per NFR-07)
router.post('/payments', requireAuth, requireRole('finance', 'director'), (req, res) => {
  const { caseRef, requestId, method, reason } = req.body || {};
  const targetRef = caseRef || requestId;
  if (!targetRef || !method) {
    return res.status(400).json({ error: 'caseRef (or requestId) and payment method are required.' });
  }

  const db = getDb();
  const c = db.prepare(`
    SELECT c.*, b.owner_user_id, b.business_name, s.name AS service_name
    FROM cases c
    JOIN businesses b ON b.id = c.business_id
    JOIN services s ON s.id = c.service_id
    WHERE c.case_ref = ? OR CAST(c.id AS TEXT) = ?
  `).get(String(targetRef), String(targetRef));

  if (!c) {
    return res.status(404).json({ error: 'Support request not found.' });
  }

  const existingPaid = db.prepare(`
    SELECT ft.id FROM fee_transactions ft
    WHERE ft.case_id = ?
      AND ft.txn_type = 'payment'
      AND NOT EXISTS (
        SELECT 1 FROM fee_transactions rev
        WHERE rev.txn_type = 'reversal' AND rev.reverses_transaction_id = ft.id
      )
  `).get(c.id);

  if (existingPaid) {
    return res.status(409).json({ error: 'Request is no longer pending; payment has already been recorded.' });
  }

  const feeRows = db.prepare('SELECT fee_type, amount FROM service_fees WHERE service_id = ? AND effective_to IS NULL').all(c.service_id);
  const officialFee = feeRows.filter((f) => f.fee_type === 'official_agency_fee').reduce((s, f) => s + Number(f.amount), 0);
  const agricareCharge = feeRows.filter((f) => f.fee_type === 'agricare_service_charge').reduce((s, f) => s + Number(f.amount), 0);
  const totalAmount = officialFee + agricareCharge || Number(c.fee_total_shown);

  const result = withTransaction(() => {
    const now = new Date().toISOString();
    const payReason = reason ? String(reason).trim() : `${c.service_name} approved fee payment`;

    const payIns = db.prepare(`
      INSERT INTO fee_transactions (case_id, business_id, txn_type, amount, service_charge, processing_fee, payment_method, reason, recorded_by, recorded_at)
      VALUES (?, ?, 'payment', ?, ?, ?, ?, ?, ?, ?)
    `).run(c.id, c.business_id, totalAmount, agricareCharge, officialFee, String(method).trim(), payReason, req.user.id, now);

    const txnId = Number(payIns.lastInsertRowid);
    const maxRct = db.prepare('SELECT COALESCE(MAX(id), 0) AS max_id FROM receipts').get();
    const receiptNo = `RCT-${String(maxRct.max_id + 94).padStart(4, '0')}`;

    db.prepare(`
      INSERT INTO receipts (receipt_no, transaction_id, issued_by, issued_at)
      VALUES (?, ?, ?, ?)
    `).run(receiptNo, txnId, req.user.id, now);

    logCaseActivity({
      caseId: c.id,
      userId: req.user.id,
      activityType: 'PAYMENT_RECORDED',
      summary: `Payment of GHC ${totalAmount.toFixed(2)} via ${method} recorded (${receiptNo})`
    });

    logAudit({
      userId: req.user.id,
      userRole: req.user.role,
      action: 'FEE_PAYMENT_RECORDED',
      entityType: 'fee_transaction',
      entityId: txnId,
      caseId: c.id,
      newValues: { caseRef: c.case_ref, amount: totalAmount, method, receiptNo, reason: payReason }
    });

    createNotification({
      userId: c.owner_user_id,
      caseId: c.id,
      title: `Payment Receipt Issued: ${receiptNo}`,
      message: `Payment of GHC ${totalAmount.toFixed(2)} for ${c.case_ref} (${c.service_name}) was recorded.`
    });

    return {
      transactionId: txnId,
      receipt: receiptNo,
      caseRef: c.case_ref,
      business: c.business_name,
      service: c.service_name,
      charge: agricareCharge,
      processing: officialFee,
      amount: totalAmount,
      method: String(method).trim(),
      date: now.slice(0, 10),
      recordedBy: req.user.fullName
    };
  });

  return res.status(201).json({ payment: result });
});

// NFR-07: Append-only reversal (corrections never edit or delete a fee row)
router.post('/reversals', requireAuth, requireRole('finance'), (req, res) => {
  const { transactionId, reason } = req.body || {};
  if (!transactionId || !reason || !String(reason).trim()) {
    return res.status(400).json({ error: 'transactionId and reason are required for a reversal.' });
  }

  const db = getDb();
  const orig = db.prepare('SELECT * FROM fee_transactions WHERE id = ?').get(transactionId);
  if (!orig) {
    return res.status(404).json({ error: 'Original transaction not found.' });
  }
  if (orig.txn_type === 'reversal') {
    return res.status(400).json({ error: 'Cannot reverse a reversal transaction.' });
  }

  const alreadyReversed = db.prepare(
    "SELECT id FROM fee_transactions WHERE txn_type = 'reversal' AND reverses_transaction_id = ?"
  ).get(orig.id);
  if (alreadyReversed) {
    return res.status(409).json({ error: 'Transaction has already been reversed.' });
  }

  const reversal = withTransaction(() => {
    const ins = db.prepare(`
      INSERT INTO fee_transactions (
        case_id, business_id, txn_type, amount, service_charge, processing_fee,
        payment_method, reason, recorded_by, reverses_transaction_id
      ) VALUES (?, ?, 'reversal', ?, ?, ?, ?, ?, ?, ?)
    `).run(
      orig.case_id,
      orig.business_id,
      orig.amount,
      orig.service_charge,
      orig.processing_fee,
      orig.payment_method,
      `Reversal of TXN #${orig.id}: ${String(reason).trim()}`,
      req.user.id,
      orig.id
    );

    const revId = Number(ins.lastInsertRowid);
    logAudit({
      userId: req.user.id,
      userRole: req.user.role,
      action: 'FEE_TRANSACTION_REVERSAL',
      entityType: 'fee_transaction',
      entityId: revId,
      caseId: orig.case_id,
      newValues: { reverses_transaction_id: orig.id, amount: orig.amount, reason }
    });
    return db.prepare('SELECT * FROM fee_transactions WHERE id = ?').get(revId);
  });

  return res.status(201).json({ reversal });
});

// NFR-07: Explicitly block UPDATE/DELETE attempts on fee transactions via API as well
router.put('/transactions/:id', requireAuth, (_req, res) => {
  return res.status(403).json({
    error: 'NFR-07: Fee transaction records are immutable and cannot be edited. Record a reversal instead.'
  });
});

router.delete('/transactions/:id', requireAuth, (_req, res) => {
  return res.status(403).json({
    error: 'NFR-07: Fee transaction records are immutable and cannot be deleted.'
  });
});

// Receipt lookup
router.get(
  '/receipts/:refOrReceiptNo',
  requireAuth,
  requireRole('entrepreneur', 'adviser', 'finance', 'programme_manager', 'director'),
  (req, res) => {
    const db = getDb();
    const q = req.params.refOrReceiptNo;
    const receipt = db.prepare(`
      SELECT r.receipt_no, r.issued_at,
             ft.id AS transaction_id, ft.amount, ft.service_charge, ft.processing_fee, ft.payment_method, ft.reason, ft.recorded_at,
             c.case_ref, b.business_name, b.owner_user_id, s.name AS service_name,
             u.full_name AS issued_by_name
      FROM receipts r
      JOIN fee_transactions ft ON ft.id = r.transaction_id
      JOIN cases c ON c.id = ft.case_id
      JOIN businesses b ON b.id = ft.business_id
      JOIN services s ON s.id = c.service_id
      JOIN users u ON u.id = r.issued_by
      WHERE r.receipt_no = ? OR c.case_ref = ?
      ORDER BY r.id DESC LIMIT 1
    `).get(q, q);

    if (!receipt) {
      return res.status(404).json({ error: 'Receipt not found.' });
    }
    if (req.user.role === 'entrepreneur' && receipt.owner_user_id !== req.user.id) {
      return res.status(403).json({ error: 'Forbidden.' });
    }
    return res.json({ receipt });
  }
);

// Export CSV for AgriCare_Finance
router.get(
  '/export.csv',
  requireAuth,
  requireRole('finance', 'programme_manager', 'director'),
  (req, res) => {
    const db = getDb();
    const records = getFinanceRecords(db, { userRole: req.user.role, userId: req.user.id });
    const lines = [
      ['Request', 'Business', 'Service', 'Service Charge GHC', 'Official Fee GHC', 'Total Amount GHC', 'Status', 'Receipt', 'Method', 'Date'],
      ...records.map((r) => [
        r.id,
        r.business,
        r.service,
        r.charge,
        r.processing,
        r.total,
        r.status,
        r.receipt || '',
        r.method || '',
        r.date || ''
      ])
    ];
    const csv = lines
      .map((row) => row.map((v) => `"${String(v).replaceAll('"', '""')}"`).join(','))
      .join('\r\n');

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="agricare-finance-report.csv"');
    return res.send(csv);
  }
);

module.exports = router;
