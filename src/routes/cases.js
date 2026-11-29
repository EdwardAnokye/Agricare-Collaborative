const express = require('express');
const { getDb, withTransaction } = require('../db/database');
const { requireAuth, requireRole } = require('../middleware/auth');
const { logAudit, logCaseActivity, createNotification } = require('../services/auditService');
const {
  normalizeStatusCode,
  findCaseByRefOrId,
  runDocumentCompletenessCheck,
  transitionCaseStatus
} = require('../services/caseService');

const router = express.Router();

function canAccessCase(user, caseRecord) {
  if (!user || !caseRecord) return false;
  if (user.role === 'entrepreneur') return caseRecord.owner_user_id === user.id;
  if (['adviser', 'compliance', 'finance', 'programme_manager', 'director'].includes(user.role)) return true;
  return false;
}

// Adviser dashboard summary (powers adviser/dashboard.php)
router.get('/adviser-dashboard', requireAuth, requireRole('adviser', 'director', 'programme_manager'), (req, res) => {
  const db = getDb();
  const isAdviser = req.user.role === 'adviser';
  const whereClause = isAdviser ? 'WHERE (c.assigned_adviser_id = ? OR c.assigned_adviser_id IS NULL)' : '';
  const params = isAdviser ? [req.user.id] : [];

  const allCases = db.prepare(`
    SELECT c.id, c.case_ref, c.status_code, c.created_at,
           b.business_name, b.owner_name,
           s.name AS service_name,
           cs.label AS status_label, cs.display_bucket AS status_bucket
    FROM cases c
    JOIN businesses b ON b.id = c.business_id
    JOIN services s ON s.id = c.service_id
    JOIN case_statuses cs ON cs.code = c.status_code
    ${whereClause}
    ORDER BY c.created_at DESC
  `).all(...params);

  const stats = {
    total: allCases.length,
    pending: allCases.filter((c) => c.status_bucket === 'pending').length,
    inProgress: allCases.filter((c) => c.status_bucket === 'progress').length,
    completed: allCases.filter((c) => c.status_bucket === 'completed').length
  };

  const apptWhere = isAdviser ? "WHERE a.adviser_id = ? AND a.status = 'scheduled'" : "WHERE a.status = 'scheduled'";
  const upcomingAppointments = db.prepare(`
    SELECT a.*, b.business_name
    FROM appointments a
    JOIN businesses b ON b.id = a.business_id
    ${apptWhere}
    ORDER BY a.appointment_date ASC, a.appointment_time ASC
    LIMIT 5
  `).all(...params);

  return res.json({
    stats,
    recentCases: allCases.slice(0, 6),
    upcomingAppointments
  });
});

// List cases (role-scoped + search/filter)
router.get(
  '/',
  requireAuth,
  requireRole('entrepreneur', 'adviser', 'compliance', 'finance', 'programme_manager', 'director'),
  (req, res) => {
    const db = getDb();
    const { q = '', status = 'all', service = 'all', approvalStatus = 'all' } = req.query;

    let sql = `
      SELECT c.id, c.case_ref, c.status_code, c.approval_status, c.description,
             c.fee_total_shown, c.fee_shown_at, c.created_at, c.updated_at, c.completed_at,
             b.id AS business_id, b.business_ref, b.business_name, b.owner_name, b.owner_user_id, b.location,
             s.id AS service_id, s.code AS service_code, s.name AS service_name, s.category AS service_category,
             cs.label AS status_label, cs.display_bucket AS status_bucket,
             u.full_name AS assigned_adviser_name
      FROM cases c
      JOIN businesses b ON b.id = c.business_id
      JOIN services s ON s.id = c.service_id
      JOIN case_statuses cs ON cs.code = c.status_code
      LEFT JOIN users u ON u.id = c.assigned_adviser_id
      WHERE 1=1
    `;
    const params = [];

    if (req.user.role === 'entrepreneur') {
      sql += ' AND b.owner_user_id = ?';
      params.push(req.user.id);
    }

    if (q && String(q).trim() !== '') {
      const term = `%${String(q).trim().toLowerCase()}%`;
      sql += ' AND (lower(b.business_name) LIKE ? OR lower(b.owner_name) LIKE ? OR lower(c.case_ref) LIKE ? OR lower(s.name) LIKE ?)';
      params.push(term, term, term, term);
    }

    if (status && status !== 'all') {
      const sLower = String(status).toLowerCase();
      sql += ' AND (lower(cs.label) = ? OR lower(cs.display_bucket) = ? OR lower(c.status_code) = ?)';
      params.push(sLower, sLower, sLower);
    }

    if (service && service !== 'all') {
      const svcLower = String(service).toLowerCase();
      sql += ' AND (lower(s.name) LIKE ? OR lower(s.code) = ? OR lower(s.category) = ?)';
      params.push(`%${svcLower}%`, svcLower, svcLower);
    }

    if (approvalStatus && approvalStatus !== 'all') {
      sql += ' AND lower(c.approval_status) = ?';
      params.push(String(approvalStatus).toLowerCase());
    }

    sql += ' ORDER BY c.created_at DESC';
    const cases = db.prepare(sql).all(...params);

    const summary = {
      total: cases.length,
      pending: cases.filter((c) => c.status_bucket === 'pending').length,
      inProgress: cases.filter((c) => c.status_bucket === 'progress').length,
      completed: cases.filter((c) => c.status_bucket === 'completed').length
    };

    return res.json({ summary, cases });
  }
);

// Get single case details
router.get(
  '/:refOrId',
  requireAuth,
  requireRole('entrepreneur', 'adviser', 'compliance', 'finance', 'programme_manager', 'director'),
  (req, res) => {
    const caseRecord = findCaseByRefOrId(req.params.refOrId);
    if (!caseRecord) {
      return res.status(404).json({ error: 'Support case not found.' });
    }
    if (!canAccessCase(req.user, caseRecord)) {
      return res.status(403).json({ error: 'Forbidden: you do not have access to this case.' });
    }

    const db = getDb();
    const documents = db.prepare(`
      SELECT d.id, d.file_name, d.mime_type, d.file_size, d.is_readable, d.review_status, d.uploaded_at,
             dt.code AS document_type_code, dt.name AS document_type_name
      FROM documents d
      JOIN document_types dt ON dt.id = d.document_type_id
      WHERE d.case_id = ?
      ORDER BY d.uploaded_at DESC
    `).all(caseRecord.id);

    const latestCheck = db.prepare(`
      SELECT * FROM document_checks WHERE case_id = ? ORDER BY id DESC LIMIT 1
    `).get(caseRecord.id);

    const requiredDocuments = db.prepare(`
      SELECT dt.id AS document_type_id, dt.code, dt.name, sr.is_mandatory
      FROM service_requirements sr
      JOIN document_types dt ON dt.id = sr.document_type_id
      WHERE sr.service_id = ?
    `).all(caseRecord.service_id);

    // FR-11 & Section 3.1: Entrepreneurs only see approved & released advice
    let adviceSql = `
      SELECT ar.*, u.full_name AS author_name, au.full_name AS approver_name
      FROM advice_records ar
      JOIN users u ON u.id = ar.author_id
      LEFT JOIN users au ON au.id = ar.approved_by
      WHERE ar.case_id = ?
    `;
    if (req.user.role === 'entrepreneur') {
      adviceSql += " AND ar.status = 'approved' AND ar.released_at IS NOT NULL";
    }
    adviceSql += ' ORDER BY ar.created_at DESC';
    const adviceRecords = db.prepare(adviceSql).all(caseRecord.id);

    const complianceReviews = ['finance', 'administrator'].includes(req.user.role)
      ? []
      : db.prepare(`
          SELECT cr.*, u.full_name AS reviewer_name
          FROM compliance_reviews cr
          JOIN users u ON u.id = cr.reviewer_id
          WHERE cr.case_id = ?
          ORDER BY cr.reviewed_at DESC
        `).all(caseRecord.id);

    const activities = db.prepare(`
      SELECT ca.*, u.full_name AS user_name
      FROM case_activities ca
      JOIN users u ON u.id = ca.user_id
      WHERE ca.case_id = ?
      ORDER BY ca.created_at DESC
    `).all(caseRecord.id);

    const statusHistory = db.prepare(`
      SELECT csh.*, u.full_name AS changed_by_name
      FROM case_status_history csh
      JOIN users u ON u.id = csh.changed_by
      WHERE csh.case_id = ?
      ORDER BY csh.changed_at DESC
    `).all(caseRecord.id);

    return res.json({
      case: caseRecord,
      documents,
      requiredDocuments,
      latestDocumentCheck: latestCheck
        ? { ...latestCheck, missing_items: JSON.parse(latestCheck.missing_items || '[]') }
        : null,
      adviceRecords,
      complianceReviews,
      activities,
      statusHistory
    });
  }
);

// FR-02 & FR-03: Submit a new support request (requires fee disclosure confirmation)
router.post('/', requireAuth, requireRole('entrepreneur', 'adviser', 'director'), (req, res) => {
  const { businessId, serviceId, serviceCode, description, feeAcknowledged, feeShownAt } = req.body || {};

  if (feeAcknowledged !== true) {
    return res.status(400).json({
      error: 'FR-02: Approved fees and required documents must be viewed and acknowledged before opening a support case.'
    });
  }

  const db = getDb();
  const business = db.prepare('SELECT * FROM businesses WHERE id = ? OR business_ref = ?').get(businessId || '', businessId || '');
  if (!business) {
    return res.status(404).json({ error: 'Business profile not found. Create a business profile first.' });
  }
  if (req.user.role === 'entrepreneur' && business.owner_user_id !== req.user.id) {
    return res.status(403).json({ error: 'Forbidden: you can only submit requests for your own business.' });
  }

  const service = db.prepare('SELECT * FROM services WHERE id = ? OR code = ?').get(serviceId || '', serviceCode || '');
  if (!service) {
    return res.status(404).json({ error: 'Service not found.' });
  }

  const feeRows = db.prepare(
    'SELECT fee_type, amount FROM service_fees WHERE service_id = ? AND effective_to IS NULL'
  ).all(service.id);
  const officialAgencyFee = feeRows.filter((f) => f.fee_type === 'official_agency_fee').reduce((s, f) => s + Number(f.amount), 0);
  const agricareCharge = feeRows.filter((f) => f.fee_type === 'agricare_service_charge').reduce((s, f) => s + Number(f.amount), 0);
  const feeTotalShown = officialAgencyFee + agricareCharge;

  // Assign an active adviser
  const adviser = db.prepare(`
    SELECT u.id FROM users u
    JOIN roles r ON r.id = u.role_id
    WHERE r.code = 'adviser' AND u.is_active = 1
    ORDER BY u.id ASC LIMIT 1
  `).get();

  const financeStaff = db.prepare(`
    SELECT u.id FROM users u
    JOIN roles r ON r.id = u.role_id
    WHERE r.code = 'finance' AND u.is_active = 1
    ORDER BY u.id ASC LIMIT 1
  `).get();

  const createdCase = withTransaction(() => {
    const maxRow = db.prepare('SELECT COALESCE(MAX(id), 0) AS max_id FROM cases').get();
    const caseRef = `REQ-${String(maxRow.max_id + 500).padStart(4, '0')}`;
    const shownTime = feeShownAt ? new Date(feeShownAt).toISOString() : new Date().toISOString();

    const ins = db.prepare(`
      INSERT INTO cases (
        case_ref, business_id, service_id, assigned_adviser_id, status_code,
        approval_status, description, fee_total_shown, fee_shown_at
      ) VALUES (?, ?, ?, ?, 'SUBMITTED', 'Pending', ?, ?, ?)
    `).run(
      caseRef,
      business.id,
      service.id,
      adviser ? adviser.id : null,
      description ? String(description).trim() : `${service.name} support request`,
      feeTotalShown,
      shownTime
    );

    const caseId = Number(ins.lastInsertRowid);

    db.prepare(`
      INSERT INTO case_status_history (case_id, old_status, new_status, changed_by, reason)
      VALUES (?, NULL, 'SUBMITTED', ?, 'Support request submitted after fee disclosure')
    `).run(caseId, req.user.id);

    // Create initial charge in D4 Fee Ledger
    db.prepare(`
      INSERT INTO fee_transactions (case_id, business_id, txn_type, amount, service_charge, processing_fee, reason, recorded_by)
      VALUES (?, ?, 'charge', ?, ?, ?, ?, ?)
    `).run(
      caseId,
      business.id,
      feeTotalShown,
      agricareCharge,
      officialAgencyFee,
      `${service.name} approved service & official fee schedule`,
      financeStaff ? financeStaff.id : req.user.id
    );

    logCaseActivity({
      caseId,
      userId: req.user.id,
      activityType: 'CASE_SUBMITTED',
      summary: `Support request ${caseRef} submitted for ${service.name}`
    });

    logAudit({
      userId: req.user.id,
      userRole: req.user.role,
      action: 'SUPPORT_REQUEST_CREATE',
      entityType: 'case',
      entityId: caseId,
      caseId,
      newValues: { case_ref: caseRef, service: service.name, fee_total_shown: feeTotalShown }
    });

    createNotification({
      userId: business.owner_user_id,
      caseId,
      title: `Request Submitted: ${caseRef}`,
      message: `Your ${service.name} request was submitted. Please upload all required documents.`
    });

    if (adviser) {
      createNotification({
        userId: adviser.id,
        caseId,
        title: `New Assigned Case: ${caseRef}`,
        message: `${business.business_name} submitted a ${service.name} request.`
      });
    }

    return findCaseByRefOrId(caseId);
  });

  return res.status(201).json({ case: createdCase });
});

// Process 3.1: Run automated document completeness check
router.post('/:refOrId/check-documents', requireAuth, (req, res) => {
  const caseRecord = findCaseByRefOrId(req.params.refOrId);
  if (!caseRecord) {
    return res.status(404).json({ error: 'Support case not found.' });
  }
  if (!canAccessCase(req.user, caseRecord)) {
    return res.status(403).json({ error: 'Forbidden.' });
  }

  const check = runDocumentCompletenessCheck(caseRecord.id, req.user);
  return res.json({ check });
});

// FR-05 & FR-06: Update case status (powers Review Actions on adviser/case-details.php)
router.patch('/:refOrId/status', requireAuth, requireRole('adviser', 'director', 'compliance'), (req, res) => {
  const caseRecord = findCaseByRefOrId(req.params.refOrId);
  if (!caseRecord) {
    return res.status(404).json({ error: 'Support case not found.' });
  }

  const { status, reason } = req.body || {};
  const newStatusCode = normalizeStatusCode(status);
  if (!newStatusCode) {
    return res.status(400).json({ error: 'status is required.' });
  }

  try {
    const updated = withTransaction(() =>
      transitionCaseStatus({ caseRecord, newStatusCode, actorUser: req.user, reason })
    );
    return res.json({ case: updated });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

// Save Adviser Notes (powers #notesForm on adviser/case-details.php)
router.post('/:refOrId/notes', requireAuth, requireRole('adviser', 'director', 'compliance'), (req, res) => {
  const caseRecord = findCaseByRefOrId(req.params.refOrId);
  if (!caseRecord) {
    return res.status(404).json({ error: 'Support case not found.' });
  }

  const { notes } = req.body || {};
  if (!notes || !String(notes).trim()) {
    return res.status(400).json({ error: 'Notes cannot be empty.' });
  }

  const cleanNotes = String(notes).trim();
  const db = getDb();
  withTransaction(() => {
    db.prepare(`UPDATE cases SET adviser_notes = ?, updated_at = datetime('now') WHERE id = ?`).run(
      cleanNotes,
      caseRecord.id
    );
    logCaseActivity({
      caseId: caseRecord.id,
      userId: req.user.id,
      activityType: 'ADVISER_NOTE',
      summary: 'Adviser notes recorded',
      details: cleanNotes
    });
    logAudit({
      userId: req.user.id,
      userRole: req.user.role,
      action: 'ADVISER_NOTES_SAVE',
      entityType: 'case',
      entityId: caseRecord.id,
      caseId: caseRecord.id,
      oldValues: { adviser_notes: caseRecord.adviser_notes },
      newValues: { adviser_notes: cleanNotes }
    });
  });

  return res.json({ case: findCaseByRefOrId(caseRecord.id), message: 'Adviser notes saved successfully.' });
});

// FR-06 & FR-11: Draft advisory guidance
router.post('/:refOrId/advice', requireAuth, requireRole('adviser'), (req, res) => {
  const caseRecord = findCaseByRefOrId(req.params.refOrId);
  if (!caseRecord) {
    return res.status(404).json({ error: 'Support case not found.' });
  }

  const { content, requiresCompliance } = req.body || {};
  if (!content || !String(content).trim()) {
    return res.status(400).json({ error: 'Advice content is required.' });
  }

  const needsCompliance =
    requiresCompliance !== undefined ? Boolean(requiresCompliance) : Boolean(caseRecord.requires_compliance);
  const initialStatus = needsCompliance ? 'pending_compliance' : 'pending_approval';

  const db = getDb();
  const ins = db.prepare(`
    INSERT INTO advice_records (case_id, author_id, content, requires_compliance, status)
    VALUES (?, ?, ?, ?, ?)
  `).run(caseRecord.id, req.user.id, String(content).trim(), needsCompliance ? 1 : 0, initialStatus);

  const advice = db.prepare('SELECT * FROM advice_records WHERE id = ?').get(Number(ins.lastInsertRowid));
  logCaseActivity({
    caseId: caseRecord.id,
    userId: req.user.id,
    activityType: 'ADVICE_DRAFTED',
    summary: `Draft advice created (${initialStatus})`
  });
  logAudit({
    userId: req.user.id,
    userRole: req.user.role,
    action: 'ADVICE_DRAFT_CREATE',
    entityType: 'advice_record',
    entityId: advice.id,
    caseId: caseRecord.id,
    newValues: { status: initialStatus }
  });

  return res.status(201).json({ advice });
});

// Compliance specialist review (Process 3.3)
router.post('/:refOrId/compliance-review', requireAuth, requireRole('compliance'), (req, res) => {
  const caseRecord = findCaseByRefOrId(req.params.refOrId);
  if (!caseRecord) {
    return res.status(404).json({ error: 'Support case not found.' });
  }

  const { adviceId = null, decision, comments } = req.body || {};
  if (!['compliant', 'action_required', 'rejected'].includes(decision) || !comments) {
    return res.status(400).json({ error: 'Valid decision (compliant|action_required|rejected) and comments are required.' });
  }

  const db = getDb();
  const review = withTransaction(() => {
    const ins = db.prepare(`
      INSERT INTO compliance_reviews (case_id, advice_id, reviewer_id, decision, comments)
      VALUES (?, ?, ?, ?, ?)
    `).run(caseRecord.id, adviceId, req.user.id, decision, String(comments).trim());

    if (adviceId && decision === 'compliant') {
      db.prepare(`UPDATE advice_records SET status = 'pending_approval' WHERE id = ? AND case_id = ?`).run(
        adviceId,
        caseRecord.id
      );
    }

    logCaseActivity({
      caseId: caseRecord.id,
      userId: req.user.id,
      activityType: 'COMPLIANCE_REVIEW',
      summary: `Compliance review recorded: ${decision}`,
      details: String(comments).trim()
    });
    logAudit({
      userId: req.user.id,
      userRole: req.user.role,
      action: 'COMPLIANCE_REVIEW_CREATE',
      entityType: 'compliance_review',
      entityId: Number(ins.lastInsertRowid),
      caseId: caseRecord.id,
      newValues: { decision, comments }
    });

    return db.prepare('SELECT * FROM compliance_reviews WHERE id = ?').get(Number(ins.lastInsertRowid));
  });

  return res.status(201).json({ complianceReview: review });
});

// FR-11: Adviser approves or rejects advice
router.post('/:refOrId/advice/:adviceId/approve', requireAuth, requireRole('adviser'), (req, res) => {
  const caseRecord = findCaseByRefOrId(req.params.refOrId);
  if (!caseRecord) {
    return res.status(404).json({ error: 'Support case not found.' });
  }

  const db = getDb();
  const advice = db.prepare('SELECT * FROM advice_records WHERE id = ? AND case_id = ?').get(req.params.adviceId, caseRecord.id);
  if (!advice) {
    return res.status(404).json({ error: 'Advice record not found.' });
  }

  const { decision, rejectionReason } = req.body || {};
  if (!['approved', 'rejected'].includes(decision)) {
    return res.status(400).json({ error: 'decision must be approved or rejected.' });
  }
  if (decision === 'rejected' && (!rejectionReason || !String(rejectionReason).trim())) {
    return res.status(400).json({ error: 'A rejection reason is required when rejecting advice.' });
  }

  const now = new Date().toISOString();
  withTransaction(() => {
    if (decision === 'approved') {
      db.prepare(`
        UPDATE advice_records
        SET status = 'approved', approved_by = ?, approved_at = ?, rejection_reason = NULL
        WHERE id = ?
      `).run(req.user.id, now, advice.id);
    } else {
      db.prepare(`
        UPDATE advice_records
        SET status = 'rejected', approved_by = ?, approved_at = ?, rejection_reason = ?
        WHERE id = ?
      `).run(req.user.id, now, String(rejectionReason).trim(), advice.id);
    }

    logCaseActivity({
      caseId: caseRecord.id,
      userId: req.user.id,
      activityType: 'ADVICE_APPROVAL',
      summary: `Advice #${advice.id} ${decision} by adviser`,
      details: rejectionReason || null
    });
    logAudit({
      userId: req.user.id,
      userRole: req.user.role,
      action: `ADVICE_${decision.toUpperCase()}`,
      entityType: 'advice_record',
      entityId: advice.id,
      caseId: caseRecord.id,
      oldValues: { status: advice.status },
      newValues: { status: decision, approved_by: req.user.id }
    });
  });

  return res.json({ advice: db.prepare('SELECT * FROM advice_records WHERE id = ?').get(advice.id) });
});

// FR-11: Release advice to entrepreneur (blocked unless status === 'approved')
router.post('/:refOrId/advice/:adviceId/release', requireAuth, requireRole('adviser'), (req, res) => {
  const caseRecord = findCaseByRefOrId(req.params.refOrId);
  if (!caseRecord) {
    return res.status(404).json({ error: 'Support case not found.' });
  }

  const db = getDb();
  const advice = db.prepare('SELECT * FROM advice_records WHERE id = ? AND case_id = ?').get(req.params.adviceId, caseRecord.id);
  if (!advice) {
    return res.status(404).json({ error: 'Advice record not found.' });
  }

  if (advice.status !== 'approved' || !advice.approved_by || !advice.approved_at) {
    return res.status(400).json({
      error: 'FR-11: Advice cannot be released to the entrepreneur until an authorised adviser approval is recorded.'
    });
  }

  const now = new Date().toISOString();
  withTransaction(() => {
    db.prepare('UPDATE advice_records SET released_at = ? WHERE id = ?').run(now, advice.id);
    logCaseActivity({
      caseId: caseRecord.id,
      userId: req.user.id,
      activityType: 'ADVICE_RELEASED',
      summary: `Approved advice #${advice.id} released to entrepreneur`
    });
    logAudit({
      userId: req.user.id,
      userRole: req.user.role,
      action: 'ADVICE_RELEASE',
      entityType: 'advice_record',
      entityId: advice.id,
      caseId: caseRecord.id,
      newValues: { released_at: now }
    });
    createNotification({
      userId: caseRecord.owner_user_id,
      caseId: caseRecord.id,
      title: `Advisory Guidance Available: ${caseRecord.case_ref}`,
      message: 'Your Enterprise Adviser has approved and released guidance for your support case.'
    });
  });

  return res.json({ advice: db.prepare('SELECT * FROM advice_records WHERE id = ?').get(advice.id) });
});

module.exports = router;
