const { getDb } = require('../db/database');

function logAudit({
  userId = null,
  userRole = null,
  action,
  entityType,
  entityId = null,
  caseId = null,
  oldValues = null,
  newValues = null
}) {
  const db = getDb();
  db.prepare(`
    INSERT INTO audit_logs (user_id, user_role, action, entity_type, entity_id, case_id, old_values, new_values)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    userId,
    userRole,
    action,
    entityType,
    entityId != null ? String(entityId) : null,
    caseId,
    oldValues != null ? JSON.stringify(oldValues) : null,
    newValues != null ? JSON.stringify(newValues) : null
  );
}

function logCaseActivity({ caseId, userId, activityType, summary, details = null }) {
  const db = getDb();
  db.prepare(`
    INSERT INTO case_activities (case_id, user_id, activity_type, summary, details)
    VALUES (?, ?, ?, ?, ?)
  `).run(caseId, userId, activityType, summary, details);
}

function createNotification({ userId, caseId = null, channel = 'in_app', title, message }) {
  if (!userId) return;
  const db = getDb();
  db.prepare(`
    INSERT INTO notifications (user_id, case_id, channel, title, message)
    VALUES (?, ?, ?, ?, ?)
  `).run(userId, caseId, channel, title, message);
}

module.exports = {
  logAudit,
  logCaseActivity,
  createNotification
};
