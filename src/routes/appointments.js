const express = require('express');
const { getDb, withTransaction } = require('../db/database');
const { requireAuth, requireRole } = require('../middleware/auth');
const { logAudit, logCaseActivity, createNotification } = require('../services/auditService');

const router = express.Router();

// FR-15: List appointments with stats & filters (powers adviser/appointments.php & dashboard.php)
router.get(
  '/',
  requireAuth,
  requireRole('entrepreneur', 'adviser', 'director', 'programme_manager'),
  (req, res) => {
    const db = getDb();
    const { search = '', status = 'all' } = req.query;

    let baseSql = `
      SELECT a.*, b.business_name, b.owner_user_id, u.full_name AS adviser_name
      FROM appointments a
      JOIN businesses b ON b.id = a.business_id
      JOIN users u ON u.id = a.adviser_id
      WHERE 1=1
    `;
    const baseParams = [];

    if (req.user.role === 'entrepreneur') {
      baseSql += ' AND b.owner_user_id = ?';
      baseParams.push(req.user.id);
    } else if (req.user.role === 'adviser') {
      baseSql += ' AND a.adviser_id = ?';
      baseParams.push(req.user.id);
    }

    const allForStats = db.prepare(baseSql).all(...baseParams);
    const stats = {
      total: allForStats.length,
      upcoming: allForStats.filter((a) => a.status === 'scheduled').length,
      completed: allForStats.filter((a) => a.status === 'completed').length,
      cancelled: allForStats.filter((a) => a.status === 'cancelled').length
    };

    let filteredSql = baseSql;
    const filteredParams = [...baseParams];
    if (search && String(search).trim()) {
      const term = `%${String(search).trim().toLowerCase()}%`;
      filteredSql += ' AND (lower(b.business_name) LIKE ? OR lower(a.appointment_type) LIKE ? OR lower(a.location) LIKE ?)';
      filteredParams.push(term, term, term);
    }
    if (status && status !== 'all') {
      filteredSql += ' AND lower(a.status) = ?';
      filteredParams.push(String(status).toLowerCase());
    }
    filteredSql += ' ORDER BY a.appointment_date ASC, a.appointment_time ASC';

    const appointments = db.prepare(filteredSql).all(...filteredParams);
    return res.json({ stats, appointments });
  }
);

// FR-15: Schedule an appointment (enforces no adviser double-booking)
router.post('/', requireAuth, requireRole('entrepreneur', 'adviser', 'director'), (req, res) => {
  const { businessId, businessName, caseId = null, adviserId, appointmentType, date, time, location, notes = '' } = req.body || {};

  if ((!businessId && !businessName) || !appointmentType || !date || !time || !location) {
    return res.status(400).json({
      error: 'business (businessId or businessName), appointmentType, date, time, and location are required.'
    });
  }

  const db = getDb();
  const business = businessId
    ? db.prepare('SELECT * FROM businesses WHERE id = ? OR business_ref = ?').get(businessId, businessId)
    : db.prepare('SELECT * FROM businesses WHERE lower(business_name) = lower(?)').get(String(businessName).trim());

  if (!business) {
    return res.status(404).json({ error: 'Business not found.' });
  }
  if (req.user.role === 'entrepreneur' && business.owner_user_id !== req.user.id) {
    return res.status(403).json({ error: 'Forbidden: you can only book appointments for your own business.' });
  }

  let targetAdviserId = adviserId;
  if (!targetAdviserId) {
    if (req.user.role === 'adviser') {
      targetAdviserId = req.user.id;
    } else {
      const fallbackAdviser = db.prepare(`
        SELECT u.id FROM users u JOIN roles r ON r.id = u.role_id
        WHERE r.code = 'adviser' AND u.is_active = 1 ORDER BY u.id ASC LIMIT 1
      `).get();
      targetAdviserId = fallbackAdviser ? fallbackAdviser.id : null;
    }
  }
  if (!targetAdviserId) {
    return res.status(400).json({ error: 'No active Enterprise Adviser available.' });
  }

  // Normalize time to HH:MM
  const normalizedTime = String(time).trim().slice(0, 5);

  const conflict = db.prepare(`
    SELECT id FROM appointments
    WHERE adviser_id = ? AND appointment_date = ? AND appointment_time = ? AND status = 'scheduled'
  `).get(targetAdviserId, String(date).trim(), normalizedTime);

  if (conflict) {
    return res.status(409).json({
      error: `Adviser already has a scheduled appointment on ${date} at ${normalizedTime}. Double-booking is not permitted.`
    });
  }

  const created = withTransaction(() => {
    const ins = db.prepare(`
      INSERT INTO appointments (case_id, business_id, adviser_id, appointment_type, appointment_date, appointment_time, location, notes, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'scheduled')
    `).run(
      caseId,
      business.id,
      targetAdviserId,
      String(appointmentType).trim(),
      String(date).trim(),
      normalizedTime,
      String(location).trim(),
      notes ? String(notes).trim() : null
    );

    const apptId = Number(ins.lastInsertRowid);
    if (caseId) {
      logCaseActivity({
        caseId,
        userId: req.user.id,
        activityType: 'APPOINTMENT_SCHEDULED',
        summary: `${appointmentType} scheduled for ${date} at ${normalizedTime}`
      });
    }
    logAudit({
      userId: req.user.id,
      userRole: req.user.role,
      action: 'APPOINTMENT_CREATE',
      entityType: 'appointment',
      entityId: apptId,
      caseId,
      newValues: { business: business.business_name, date, time: normalizedTime, location }
    });

    createNotification({
      userId: business.owner_user_id,
      caseId,
      title: 'Advisory Appointment Scheduled',
      message: `${appointmentType} for ${business.business_name} on ${date} at ${normalizedTime} (${location}).`
    });

    return db.prepare(`
      SELECT a.*, b.business_name, u.full_name AS adviser_name
      FROM appointments a
      JOIN businesses b ON b.id = a.business_id
      JOIN users u ON u.id = a.adviser_id
      WHERE a.id = ?
    `).get(apptId);
  });

  return res.status(201).json({ appointment: created });
});

// Cancel appointment (powers cancelAppointment() on adviser/appointments.php)
router.patch('/:id/cancel', requireAuth, requireRole('entrepreneur', 'adviser', 'director'), (req, res) => {
  const db = getDb();
  const appt = db.prepare(`
    SELECT a.*, b.owner_user_id, b.business_name
    FROM appointments a
    JOIN businesses b ON b.id = a.business_id
    WHERE a.id = ?
  `).get(req.params.id);

  if (!appt) {
    return res.status(404).json({ error: 'Appointment not found.' });
  }
  if (req.user.role === 'entrepreneur' && appt.owner_user_id !== req.user.id) {
    return res.status(403).json({ error: 'Forbidden.' });
  }
  if (appt.status === 'cancelled') {
    return res.status(400).json({ error: 'Appointment is already cancelled.' });
  }

  withTransaction(() => {
    db.prepare(`UPDATE appointments SET status = 'cancelled', updated_at = datetime('now') WHERE id = ?`).run(appt.id);
    if (appt.case_id) {
      logCaseActivity({
        caseId: appt.case_id,
        userId: req.user.id,
        activityType: 'APPOINTMENT_CANCELLED',
        summary: `Appointment on ${appt.appointment_date} at ${appt.appointment_time} cancelled`
      });
    }
    logAudit({
      userId: req.user.id,
      userRole: req.user.role,
      action: 'APPOINTMENT_CANCEL',
      entityType: 'appointment',
      entityId: appt.id,
      caseId: appt.case_id,
      oldValues: { status: appt.status },
      newValues: { status: 'cancelled' }
    });
    createNotification({
      userId: appt.owner_user_id,
      caseId: appt.case_id,
      title: 'Appointment Cancelled',
      message: `Your ${appt.appointment_type} appointment on ${appt.appointment_date} at ${appt.appointment_time} was cancelled.`
    });
  });

  return res.json({ appointment: db.prepare('SELECT * FROM appointments WHERE id = ?').get(appt.id) });
});

// Complete appointment & record session notes (FR-15)
router.patch('/:id/complete', requireAuth, requireRole('adviser', 'director'), (req, res) => {
  const db = getDb();
  const appt = db.prepare('SELECT * FROM appointments WHERE id = ?').get(req.params.id);
  if (!appt) {
    return res.status(404).json({ error: 'Appointment not found.' });
  }
  const { notes } = req.body || {};

  withTransaction(() => {
    db.prepare(`
      UPDATE appointments
      SET status = 'completed', notes = COALESCE(?, notes), updated_at = datetime('now')
      WHERE id = ?
    `).run(notes ? String(notes).trim() : null, appt.id);

    if (appt.case_id) {
      logCaseActivity({
        caseId: appt.case_id,
        userId: req.user.id,
        activityType: 'ADVISORY_SESSION_RECORDED',
        summary: `Advisory session (${appt.appointment_type}) completed`,
        details: notes || appt.notes || null
      });
    }
    logAudit({
      userId: req.user.id,
      userRole: req.user.role,
      action: 'APPOINTMENT_COMPLETE',
      entityType: 'appointment',
      entityId: appt.id,
      caseId: appt.case_id,
      oldValues: { status: appt.status },
      newValues: { status: 'completed', notes }
    });
  });

  return res.json({ appointment: db.prepare('SELECT * FROM appointments WHERE id = ?').get(appt.id) });
});

module.exports = router;
