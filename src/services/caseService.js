const { getDb } = require('../db/database');
const { logAudit, logCaseActivity, createNotification } = require('./auditService');

const STATUS_ALIASES = {
  'pending': 'READY_FOR_ADVISER_REVIEW',
  'pending review': 'READY_FOR_ADVISER_REVIEW',
  'submitted': 'SUBMITTED',
  'ready_for_adviser_review': 'READY_FOR_ADVISER_REVIEW',
  'action_required': 'ACTION_REQUIRED',
  'action required': 'ACTION_REQUIRED',
  'pending documents': 'PENDING_DOCUMENTS',
  'pending_documents': 'PENDING_DOCUMENTS',
  'in progress': 'UNDER_REVIEW',
  'under_review': 'UNDER_REVIEW',
  'decision_pending': 'DECISION_PENDING',
  'decision pending': 'DECISION_PENDING',
  'completed': 'COMPLETED',
  'approved': 'APPROVED',
  'rejected': 'REJECTED'
};

function normalizeStatusCode(input) {
  if (!input) return null;
  const key = String(input).trim().toLowerCase();
  return STATUS_ALIASES[key] || String(input).trim().toUpperCase();
}

function findCaseByRefOrId(refOrId) {
  const db = getDb();
  return db.prepare(`
    SELECT c.*,
           b.business_ref, b.business_name, b.owner_user_id, b.owner_name, b.business_type,
           b.location, b.contact_number, b.email AS business_email,
           d.name AS district_name, vc.name AS value_chain_name,
           s.code AS service_code, s.name AS service_name, s.category AS service_category, s.requires_compliance,
           cs.label AS status_label, cs.display_bucket AS status_bucket,
           u.full_name AS assigned_adviser_name
    FROM cases c
    JOIN businesses b ON b.id = c.business_id
    JOIN districts d ON d.id = b.district_id
    JOIN value_chains vc ON vc.id = b.value_chain_id
    JOIN services s ON s.id = c.service_id
    JOIN case_statuses cs ON cs.code = c.status_code
    LEFT JOIN users u ON u.id = c.assigned_adviser_id
    WHERE c.case_ref = ? OR CAST(c.id AS TEXT) = ?
  `).get(String(refOrId), String(refOrId));
}

function runDocumentCompletenessCheck(caseId, actorUser = null) {
  const db = getDb();
  const c = db.prepare(`
    SELECT c.id, c.case_ref, c.service_id, c.status_code, c.assigned_adviser_id,
           b.owner_user_id, b.business_name
    FROM cases c
    JOIN businesses b ON b.id = c.business_id
    WHERE c.id = ?
  `).get(caseId);
  if (!c) return null;

  const mandatory = db.prepare(`
    SELECT dt.id AS document_type_id, dt.code, dt.name
    FROM service_requirements sr
    JOIN document_types dt ON dt.id = sr.document_type_id
    WHERE sr.service_id = ? AND sr.is_mandatory = 1
  `).all(c.service_id);

  const uploaded = db.prepare(`
    SELECT document_type_id, is_readable, review_status
    FROM documents
    WHERE case_id = ?
  `).all(c.id);

  const validDocTypeIds = new Set(
    uploaded
      .filter((d) => d.is_readable === 1 && d.review_status !== 'rejected' && d.review_status !== 'missing')
      .map((d) => d.document_type_id)
  );

  const missingItems = mandatory
    .filter((reqDoc) => !validDocTypeIds.has(reqDoc.document_type_id))
    .map((reqDoc) => ({ documentTypeId: reqDoc.document_type_id, code: reqDoc.code, name: reqDoc.name }));

  const result = missingItems.length === 0 ? 'complete' : 'incomplete';

  db.prepare(`
    INSERT INTO document_checks (case_id, result, missing_items, checked_by)
    VALUES (?, ?, ?, ?)
  `).run(c.id, result, JSON.stringify(missingItems), actorUser ? actorUser.id : null);

  let nextStatus = c.status_code;
  if (result === 'complete' && ['SUBMITTED', 'ACTION_REQUIRED', 'PENDING_DOCUMENTS'].includes(c.status_code)) {
    nextStatus = 'READY_FOR_ADVISER_REVIEW';
  } else if (result === 'incomplete' && ['SUBMITTED', 'READY_FOR_ADVISER_REVIEW'].includes(c.status_code)) {
    nextStatus = 'ACTION_REQUIRED';
  }

  if (nextStatus !== c.status_code) {
    db.prepare(`UPDATE cases SET status_code = ?, updated_at = datetime('now') WHERE id = ?`).run(nextStatus, c.id);
    const changerId = actorUser ? actorUser.id : (c.assigned_adviser_id || c.owner_user_id);
    db.prepare(`
      INSERT INTO case_status_history (case_id, old_status, new_status, changed_by, reason)
      VALUES (?, ?, ?, ?, ?)
    `).run(
      c.id,
      c.status_code,
      nextStatus,
      changerId,
      result === 'complete' ? 'Automated document check passed' : `Missing documents: ${missingItems.map((m) => m.name).join(', ')}`
    );

    if (result === 'complete') {
      createNotification({
        userId: c.owner_user_id,
        caseId: c.id,
        title: `Case ${c.case_ref} Ready for Review`,
        message: 'All required documents have been verified and your case is ready for adviser review.'
      });
      if (c.assigned_adviser_id) {
        createNotification({
          userId: c.assigned_adviser_id,
          caseId: c.id,
          title: `Case Ready: ${c.case_ref}`,
          message: `${c.business_name} has submitted all required documents.`
        });
      }
    } else {
      createNotification({
        userId: c.owner_user_id,
        caseId: c.id,
        title: `Action Required: ${c.case_ref}`,
        message: `Missing or unreadable required documents: ${missingItems.map((m) => m.name).join(', ')}. Please upload them to proceed.`
      });
    }
  }

  logAudit({
    userId: actorUser ? actorUser.id : null,
    userRole: actorUser ? actorUser.role : 'system',
    action: 'DOCUMENT_COMPLETENESS_CHECK',
    entityType: 'case',
    entityId: c.id,
    caseId: c.id,
    newValues: { result, missingItems, nextStatus }
  });

  return { result, missingItems, statusCode: nextStatus };
}

function transitionCaseStatus({ caseRecord, newStatusCode, actorUser, reason = '' }) {
  const db = getDb();
  const validStatus = db.prepare('SELECT code, label FROM case_statuses WHERE code = ?').get(newStatusCode);
  if (!validStatus) {
    throw new Error(`Invalid case status code: ${newStatusCode}`);
  }

  const completedAtSql = ['COMPLETED', 'APPROVED'].includes(newStatusCode)
    ? ", completed_at = COALESCE(completed_at, datetime('now'))"
    : '';

  db.prepare(`
    UPDATE cases
    SET status_code = ?, updated_at = datetime('now')${completedAtSql}
    WHERE id = ?
  `).run(newStatusCode, caseRecord.id);

  db.prepare(`
    INSERT INTO case_status_history (case_id, old_status, new_status, changed_by, reason)
    VALUES (?, ?, ?, ?, ?)
  `).run(caseRecord.id, caseRecord.status_code, newStatusCode, actorUser.id, reason || `Updated to ${validStatus.label}`);

  logCaseActivity({
    caseId: caseRecord.id,
    userId: actorUser.id,
    activityType: 'STATUS_CHANGE',
    summary: `Case status changed from ${caseRecord.status_code} to ${newStatusCode}`,
    details: reason || null
  });

  logAudit({
    userId: actorUser.id,
    userRole: actorUser.role,
    action: 'CASE_STATUS_UPDATE',
    entityType: 'case',
    entityId: caseRecord.id,
    caseId: caseRecord.id,
    oldValues: { status_code: caseRecord.status_code },
    newValues: { status_code: newStatusCode, reason }
  });

  createNotification({
    userId: caseRecord.owner_user_id,
    caseId: caseRecord.id,
    title: `Case ${caseRecord.case_ref} Status Updated`,
    message: `Your ${caseRecord.service_name} case is now: ${validStatus.label}.${reason ? ' ' + reason : ''}`
  });

  return findCaseByRefOrId(caseRecord.id);
}

module.exports = {
  normalizeStatusCode,
  findCaseByRefOrId,
  runDocumentCompletenessCheck,
  transitionCaseStatus
};
