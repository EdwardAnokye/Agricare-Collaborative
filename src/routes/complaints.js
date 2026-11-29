const express = require('express');
const { getDb, withTransaction } = require('../db/database');
const { requireAuth, requireRole } = require('../middleware/auth');
const { logAudit, createNotification } = require('../services/auditService');

const router = express.Router();

// FR-16: List complaints (Section 3.1: entrepreneur own, finance read, programme_manager read/update, director read/update)
router.get(
  '/',
  requireAuth,
  requireRole('entrepreneur', 'finance', 'programme_manager', 'director'),
  (req, res) => {
    const db = getDb();
    let sql = `
      SELECT cmp.*, b.business_name, b.business_ref, c.case_ref, u.full_name AS submitted_by_name
      FROM complaints cmp
      JOIN businesses b ON b.id = cmp.business_id
      LEFT JOIN cases c ON c.id = cmp.case_id
      JOIN users u ON u.id = cmp.submitted_by
    `;
    const params = [];
    if (req.user.role === 'entrepreneur') {
      sql += ' WHERE b.owner_user_id = ?';
      params.push(req.user.id);
    }
    sql += ' ORDER BY cmp.created_at DESC';

    const complaints = db.prepare(sql).all(...params).map((cmp) => ({
      ...cmp,
      actions: db.prepare(`
        SELECT ca.*, u.full_name AS performed_by_name
        FROM complaint_actions ca
        JOIN users u ON u.id = ca.performed_by
        WHERE ca.complaint_id = ?
        ORDER BY ca.created_at ASC
      `).all(cmp.id)
    }));

    return res.json({ complaints });
  }
);

// FR-16: Submit complaint about fees or service
router.post('/', requireAuth, requireRole('entrepreneur'), (req, res) => {
  const { businessId, caseId = null, category, subject, description } = req.body || {};
  if (!businessId || !['fee', 'service', 'other'].includes(category) || !subject || !description) {
    return res.status(400).json({
      error: 'businessId, valid category (fee|service|other), subject, and description are required.'
    });
  }

  const db = getDb();
  const business = db.prepare('SELECT * FROM businesses WHERE id = ? OR business_ref = ?').get(businessId, businessId);
  if (!business) {
    return res.status(404).json({ error: 'Business not found.' });
  }
  if (business.owner_user_id !== req.user.id) {
    return res.status(403).json({ error: 'Forbidden: you can only file complaints for your own business.' });
  }

  const created = withTransaction(() => {
    const maxRow = db.prepare('SELECT COALESCE(MAX(id), 0) AS max_id FROM complaints').get();
    const ref = `CMP-${new Date().getFullYear()}-${String(maxRow.max_id + 1).padStart(3, '0')}`;

    const ins = db.prepare(`
      INSERT INTO complaints (complaint_ref, business_id, case_id, category, subject, description, status, submitted_by)
      VALUES (?, ?, ?, ?, ?, ?, 'open', ?)
    `).run(ref, business.id, caseId, category, String(subject).trim(), String(description).trim(), req.user.id);

    const cmpId = Number(ins.lastInsertRowid);
    logAudit({
      userId: req.user.id,
      userRole: req.user.role,
      action: 'COMPLAINT_SUBMIT',
      entityType: 'complaint',
      entityId: cmpId,
      caseId,
      newValues: { complaint_ref: ref, category, subject }
    });

    // Notify Programme Managers
    const managers = db.prepare(`
      SELECT u.id FROM users u JOIN roles r ON r.id = u.role_id
      WHERE r.code IN ('programme_manager', 'director') AND u.is_active = 1
    `).all();
    for (const m of managers) {
      createNotification({
        userId: m.id,
        caseId,
        title: `New Complaint: ${ref}`,
        message: `${business.business_name} submitted a ${category} complaint: ${subject}`
      });
    }

    return db.prepare('SELECT * FROM complaints WHERE id = ?').get(cmpId);
  });

  return res.status(201).json({ complaint: created });
});

// FR-16: Track complaint to resolution
router.post('/:id/actions', requireAuth, requireRole('programme_manager', 'director'), (req, res) => {
  const { actionTaken, newStatus } = req.body || {};
  if (!actionTaken || !['open', 'under_investigation', 'resolved', 'closed'].includes(newStatus)) {
    return res.status(400).json({
      error: 'actionTaken and valid newStatus (open|under_investigation|resolved|closed) are required.'
    });
  }

  const db = getDb();
  const cmp = db.prepare('SELECT * FROM complaints WHERE id = ? OR complaint_ref = ?').get(req.params.id, req.params.id);
  if (!cmp) {
    return res.status(404).json({ error: 'Complaint not found.' });
  }

  const updated = withTransaction(() => {
    db.prepare(`
      INSERT INTO complaint_actions (complaint_id, action_taken, new_status, performed_by)
      VALUES (?, ?, ?, ?)
    `).run(cmp.id, String(actionTaken).trim(), newStatus, req.user.id);

    db.prepare(`UPDATE complaints SET status = ?, updated_at = datetime('now') WHERE id = ?`).run(newStatus, cmp.id);

    logAudit({
      userId: req.user.id,
      userRole: req.user.role,
      action: 'COMPLAINT_ACTION_UPDATE',
      entityType: 'complaint',
      entityId: cmp.id,
      caseId: cmp.case_id,
      oldValues: { status: cmp.status },
      newValues: { status: newStatus, actionTaken }
    });

    createNotification({
      userId: cmp.submitted_by,
      caseId: cmp.case_id,
      title: `Complaint Update: ${cmp.complaint_ref}`,
      message: `Status changed to ${newStatus.replace('_', ' ')}: ${actionTaken}`
    });

    return db.prepare('SELECT * FROM complaints WHERE id = ?').get(cmp.id);
  });

  return res.json({ complaint: updated });
});

module.exports = router;
