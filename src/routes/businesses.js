const express = require('express');
const { getDb } = require('../db/database');
const { requireAuth, requireRole } = require('../middleware/auth');
const { logAudit } = require('../services/auditService');

const router = express.Router();

// Access matrix (Section 3.1): administrator has None on business profiles
router.get(
  '/',
  requireAuth,
  requireRole('entrepreneur', 'adviser', 'compliance', 'finance', 'programme_manager', 'director'),
  (req, res) => {
    const db = getDb();
    let sql = `
      SELECT b.*, d.name AS district_name, d.region, vc.name AS value_chain_name
      FROM businesses b
      JOIN districts d ON d.id = b.district_id
      JOIN value_chains vc ON vc.id = b.value_chain_id
    `;
    const params = [];

    if (req.user.role === 'entrepreneur') {
      sql += ' WHERE b.owner_user_id = ?';
      params.push(req.user.id);
    } else if (req.user.role === 'compliance') {
      sql += ' WHERE b.id IN (SELECT DISTINCT business_id FROM cases)';
    }

    sql += ' ORDER BY b.business_name ASC';
    const businesses = db.prepare(sql).all(...params);
    return res.json({ businesses });
  }
);

router.get(
  '/:id',
  requireAuth,
  requireRole('entrepreneur', 'adviser', 'compliance', 'finance', 'programme_manager', 'director'),
  (req, res) => {
    const db = getDb();
    const business = db.prepare(`
      SELECT b.*, d.name AS district_name, d.region, vc.name AS value_chain_name
      FROM businesses b
      JOIN districts d ON d.id = b.district_id
      JOIN value_chains vc ON vc.id = b.value_chain_id
      WHERE b.id = ? OR b.business_ref = ?
    `).get(req.params.id, req.params.id);

    if (!business) {
      return res.status(404).json({ error: 'Business profile not found.' });
    }
    if (req.user.role === 'entrepreneur' && business.owner_user_id !== req.user.id) {
      return res.status(403).json({ error: 'Forbidden: you can only view your own business profile.' });
    }
    return res.json({ business });
  }
);

// FR-14 + NFR-02 (Ghana Data Protection Act 843 consent check)
router.post(
  '/',
  requireAuth,
  requireRole('entrepreneur', 'adviser', 'director'),
  (req, res) => {
    const {
      businessName,
      ownerName,
      businessType,
      districtId,
      valueChainId,
      location,
      contactNumber,
      email,
      consentGiven
    } = req.body || {};

    if (consentGiven !== true) {
      return res.status(400).json({
        error: 'Data protection consent (Act 843) must be confirmed before collecting business data.'
      });
    }

    if (!businessName || !districtId || !valueChainId || !location || !contactNumber) {
      return res.status(400).json({
        error: 'businessName, districtId, valueChainId, location, and contactNumber are required.'
      });
    }

    const db = getDb();
    const district = db.prepare('SELECT id FROM districts WHERE id = ?').get(districtId);
    const vc = db.prepare('SELECT id FROM value_chains WHERE id = ?').get(valueChainId);
    if (!district || !vc) {
      return res.status(400).json({ error: 'Invalid districtId or valueChainId.' });
    }

    const countRow = db.prepare('SELECT COALESCE(MAX(id), 0) AS max_id FROM businesses').get();
    const businessRef = `GH-${String(countRow.max_id + 101).padStart(5, '0')}`;
    const consentAt = new Date().toISOString();

    const ins = db.prepare(`
      INSERT INTO businesses (
        business_ref, owner_user_id, district_id, value_chain_id,
        business_name, owner_name, business_type, location,
        contact_number, email, consent_given, consent_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
    `).run(
      businessRef,
      req.user.id,
      district.id,
      vc.id,
      String(businessName).trim(),
      ownerName ? String(ownerName).trim() : req.user.fullName,
      businessType ? String(businessType).trim() : 'Agricultural Enterprise',
      String(location).trim(),
      String(contactNumber).trim(),
      email ? String(email).trim() : req.user.email,
      consentAt
    );

    const created = db.prepare('SELECT * FROM businesses WHERE id = ?').get(Number(ins.lastInsertRowid));
    logAudit({
      userId: req.user.id,
      userRole: req.user.role,
      action: 'BUSINESS_PROFILE_CREATE',
      entityType: 'business',
      entityId: created.id,
      newValues: { business_ref: created.business_ref, business_name: created.business_name, consent_at: consentAt }
    });

    return res.status(201).json({ business: created });
  }
);

router.put(
  '/:id',
  requireAuth,
  requireRole('entrepreneur'),
  (req, res) => {
    const db = getDb();
    const existing = db.prepare('SELECT * FROM businesses WHERE id = ? OR business_ref = ?').get(req.params.id, req.params.id);
    if (!existing) {
      return res.status(404).json({ error: 'Business profile not found.' });
    }
    if (existing.owner_user_id !== req.user.id) {
      return res.status(403).json({ error: 'Forbidden: you can only update your own business profile.' });
    }

    const { businessName, ownerName, businessType, districtId, valueChainId, location, contactNumber, email } = req.body || {};

    db.prepare(`
      UPDATE businesses
      SET business_name = ?,
          owner_name = ?,
          business_type = ?,
          district_id = ?,
          value_chain_id = ?,
          location = ?,
          contact_number = ?,
          email = ?,
          updated_at = datetime('now')
      WHERE id = ?
    `).run(
      businessName ? String(businessName).trim() : existing.business_name,
      ownerName ? String(ownerName).trim() : existing.owner_name,
      businessType ? String(businessType).trim() : existing.business_type,
      districtId || existing.district_id,
      valueChainId || existing.value_chain_id,
      location ? String(location).trim() : existing.location,
      contactNumber ? String(contactNumber).trim() : existing.contact_number,
      email ? String(email).trim() : existing.email,
      existing.id
    );

    const updated = db.prepare('SELECT * FROM businesses WHERE id = ?').get(existing.id);
    logAudit({
      userId: req.user.id,
      userRole: req.user.role,
      action: 'BUSINESS_PROFILE_UPDATE',
      entityType: 'business',
      entityId: existing.id,
      oldValues: existing,
      newValues: updated
    });

    return res.json({ business: updated });
  }
);

module.exports = router;
