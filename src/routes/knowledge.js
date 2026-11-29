const express = require('express');
const { getDb, withTransaction } = require('../db/database');
const { requireAuth, requireRole } = require('../middleware/auth');
const { logAudit } = require('../services/auditService');

const router = express.Router();

function enrichService(db, service) {
  const fees = db.prepare(`
    SELECT id, fee_type, label, amount, effective_from
    FROM service_fees
    WHERE service_id = ? AND effective_to IS NULL
    ORDER BY fee_type DESC, id ASC
  `).all(service.id);

  const officialAgencyFee = fees
    .filter((f) => f.fee_type === 'official_agency_fee')
    .reduce((sum, f) => sum + Number(f.amount), 0);
  const agricareServiceCharge = fees
    .filter((f) => f.fee_type === 'agricare_service_charge')
    .reduce((sum, f) => sum + Number(f.amount), 0);

  const requirements = db.prepare(`
    SELECT sr.id, sr.is_mandatory, sr.notes,
           dt.id AS document_type_id, dt.code, dt.name, dt.description
    FROM service_requirements sr
    JOIN document_types dt ON dt.id = sr.document_type_id
    WHERE sr.service_id = ?
    ORDER BY sr.id ASC
  `).all(service.id);

  const steps = db.prepare(`
    SELECT id, step_number, step_title, instructions, updated_at
    FROM regulatory_guidance
    WHERE service_id = ?
    ORDER BY step_number ASC
  `).all(service.id);

  return {
    id: service.id,
    code: service.code,
    name: service.name,
    category: service.category,
    description: service.description,
    estimatedDays: service.estimated_days,
    requiresCompliance: Boolean(service.requires_compliance),
    agency: {
      id: service.agency_id,
      code: service.agency_code,
      name: service.agency_name
    },
    fees: {
      officialAgencyFee,
      agricareServiceCharge,
      totalFee: officialAgencyFee + agricareServiceCharge,
      breakdown: fees,
      feeShownAt: new Date().toISOString()
    },
    requiredDocuments: requirements,
    steps
  };
}

// FR-01 & FR-02: Display steps, verified fees, and required documents
router.get('/services', (req, res) => {
  const db = getDb();
  const rows = db.prepare(`
    SELECT s.*, a.code AS agency_code, a.name AS agency_name
    FROM services s
    JOIN agencies a ON a.id = s.agency_id
    WHERE s.is_active = 1
    ORDER BY s.id ASC
  `).all();

  const services = rows.map((row) => enrichService(db, row));
  return res.json({ services });
});

router.get('/services/:codeOrId', (req, res) => {
  const db = getDb();
  const param = req.params.codeOrId;
  const row = db.prepare(`
    SELECT s.*, a.code AS agency_code, a.name AS agency_name
    FROM services s
    JOIN agencies a ON a.id = s.agency_id
    WHERE s.is_active = 1 AND (s.code = ? OR CAST(s.id AS TEXT) = ?)
  `).get(param, param);

  if (!row) {
    return res.status(404).json({ error: 'Service not found.' });
  }
  return res.json({ service: enrichService(db, row) });
});

router.get('/metadata', (_req, res) => {
  const db = getDb();
  return res.json({
    districts: db.prepare('SELECT id, name, region, is_pilot FROM districts ORDER BY is_pilot DESC, name ASC').all(),
    valueChains: db.prepare('SELECT id, name, is_priority FROM value_chains ORDER BY is_priority DESC, name ASC').all(),
    documentTypes: db.prepare('SELECT id, code, name, description FROM document_types ORDER BY id ASC').all(),
    agencies: db.prepare('SELECT id, code, name, description FROM agencies ORDER BY id ASC').all(),
    caseStatuses: db.prepare('SELECT code, label, display_bucket, sort_order FROM case_statuses ORDER BY sort_order ASC').all()
  });
});

// FR-12 & NFR-09: Authorised staff update approved fees (versioned + audited)
router.put('/fees/:feeId', requireAuth, requireRole('finance', 'administrator', 'director'), (req, res) => {
  const { amount, label } = req.body || {};
  const numericAmount = Number(amount);
  if (Number.isNaN(numericAmount) || numericAmount < 0) {
    return res.status(400).json({ error: 'Valid non-negative amount is required.' });
  }

  const db = getDb();
  const existing = db.prepare('SELECT * FROM service_fees WHERE id = ? AND effective_to IS NULL').get(req.params.feeId);
  if (!existing) {
    return res.status(404).json({ error: 'Active service fee entry not found.' });
  }

  const newFee = withTransaction(() => {
    const now = new Date().toISOString();
    db.prepare('UPDATE service_fees SET effective_to = ? WHERE id = ?').run(now, existing.id);
    const ins = db.prepare(`
      INSERT INTO service_fees (service_id, fee_type, label, amount, effective_from, updated_by)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(
      existing.service_id,
      existing.fee_type,
      label ? String(label).trim() : existing.label,
      numericAmount,
      now,
      req.user.id
    );

    const created = db.prepare('SELECT * FROM service_fees WHERE id = ?').get(Number(ins.lastInsertRowid));
    logAudit({
      userId: req.user.id,
      userRole: req.user.role,
      action: 'FEE_SCHEDULE_UPDATE',
      entityType: 'service_fee',
      entityId: created.id,
      oldValues: { id: existing.id, label: existing.label, amount: existing.amount },
      newValues: { id: created.id, label: created.label, amount: created.amount }
    });
    return created;
  });

  return res.json({ fee: newFee });
});

// FR-12 & NFR-09: Authorised staff update regulatory guidance without a developer
router.put('/guidance/:guidanceId', requireAuth, requireRole('compliance', 'administrator', 'director'), (req, res) => {
  const { stepTitle, instructions } = req.body || {};
  if (!stepTitle && !instructions) {
    return res.status(400).json({ error: 'stepTitle or instructions is required.' });
  }

  const db = getDb();
  const existing = db.prepare('SELECT * FROM regulatory_guidance WHERE id = ?').get(req.params.guidanceId);
  if (!existing) {
    return res.status(404).json({ error: 'Guidance step not found.' });
  }

  const nextTitle = stepTitle ? String(stepTitle).trim() : existing.step_title;
  const nextInstr = instructions ? String(instructions).trim() : existing.instructions;

  db.prepare(`
    UPDATE regulatory_guidance
    SET step_title = ?, instructions = ?, updated_by = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(nextTitle, nextInstr, req.user.id, existing.id);

  const updated = db.prepare('SELECT * FROM regulatory_guidance WHERE id = ?').get(existing.id);

  logAudit({
    userId: req.user.id,
    userRole: req.user.role,
    action: 'GUIDANCE_UPDATE',
    entityType: 'regulatory_guidance',
    entityId: existing.id,
    oldValues: { step_title: existing.step_title, instructions: existing.instructions },
    newValues: { step_title: updated.step_title, instructions: updated.instructions }
  });

  return res.json({ guidance: updated });
});

router.post('/services/:serviceId/guidance', requireAuth, requireRole('compliance', 'administrator', 'director'), (req, res) => {
  const { stepNumber, stepTitle, instructions } = req.body || {};
  if (!stepTitle || !instructions) {
    return res.status(400).json({ error: 'stepTitle and instructions are required.' });
  }

  const db = getDb();
  const service = db.prepare('SELECT id FROM services WHERE id = ?').get(req.params.serviceId);
  if (!service) {
    return res.status(404).json({ error: 'Service not found.' });
  }

  const maxStep = db.prepare('SELECT COALESCE(MAX(step_number), 0) AS max_step FROM regulatory_guidance WHERE service_id = ?').get(service.id);
  const num = Number(stepNumber) || maxStep.max_step + 1;

  const ins = db.prepare(`
    INSERT INTO regulatory_guidance (service_id, step_number, step_title, instructions, updated_by)
    VALUES (?, ?, ?, ?, ?)
  `).run(service.id, num, String(stepTitle).trim(), String(instructions).trim(), req.user.id);

  const created = db.prepare('SELECT * FROM regulatory_guidance WHERE id = ?').get(Number(ins.lastInsertRowid));
  logAudit({
    userId: req.user.id,
    userRole: req.user.role,
    action: 'GUIDANCE_CREATE',
    entityType: 'regulatory_guidance',
    entityId: created.id,
    newValues: created
  });

  return res.status(201).json({ guidance: created });
});

module.exports = router;
