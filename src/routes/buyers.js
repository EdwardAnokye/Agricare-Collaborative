const express = require('express');
const { getDb, withTransaction } = require('../db/database');
const { requireAuth, requireRole } = require('../middleware/auth');
const { logAudit } = require('../services/auditService');

const router = express.Router();

// FR-17: Buyer Directory
router.get('/', requireAuth, (req, res) => {
  const db = getDb();
  const { search = '', valueChainId, districtId } = req.query;
  const rows = db.prepare(`
    SELECT b.*, d.name AS district_name,
           GROUP_CONCAT(vc.name, ', ') AS value_chains
    FROM buyers b
    LEFT JOIN districts d ON d.id = b.district_id
    LEFT JOIN buyer_value_chains bvc ON bvc.buyer_id = b.id
    LEFT JOIN value_chains vc ON vc.id = bvc.value_chain_id
    WHERE b.is_active = 1
      AND (? = '' OR lower(b.name) LIKE '%' || lower(?) || '%' OR lower(b.category) LIKE '%' || lower(?) || '%')
      AND (? IS NULL OR b.district_id = ?)
      AND (? IS NULL OR b.id IN (SELECT buyer_id FROM buyer_value_chains WHERE value_chain_id = ?))
    GROUP BY b.id
    ORDER BY b.name ASC
  `).all(
    search, search, search,
    districtId || null, districtId || null,
    valueChainId || null, valueChainId || null
  );

  return res.json({ buyers: rows });
});

router.post('/', requireAuth, requireRole('adviser', 'programme_manager', 'director', 'administrator'), (req, res) => {
  const { name, category, districtId, contactPerson, contactPhone, contactEmail, requirements, valueChainIds = [] } = req.body || {};
  if (!name || !category) {
    return res.status(400).json({ error: 'name and category are required.' });
  }

  const buyer = withTransaction((db) => {
    const ins = db.prepare(`
      INSERT INTO buyers (name, category, district_id, contact_person, contact_phone, contact_email, requirements)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      String(name).trim(),
      String(category).trim(),
      districtId || null,
      contactPerson || null,
      contactPhone || null,
      contactEmail || null,
      requirements || null
    );
    const buyerId = Number(ins.lastInsertRowid);
    const insBvc = db.prepare('INSERT OR IGNORE INTO buyer_value_chains (buyer_id, value_chain_id) VALUES (?, ?)');
    for (const vcId of Array.isArray(valueChainIds) ? valueChainIds : []) {
      insBvc.run(buyerId, vcId);
    }
    logAudit({
      userId: req.user.id,
      userRole: req.user.role,
      action: 'BUYER_CREATE',
      entityType: 'buyer',
      entityId: buyerId,
      newValues: { name, category }
    });
    return db.prepare('SELECT * FROM buyers WHERE id = ?').get(buyerId);
  });

  return res.status(201).json({ buyer });
});

// Market Linkages
router.get('/linkages', requireAuth, (req, res) => {
  const db = getDb();
  let sql = `
    SELECT ml.*, b.business_name, b.business_ref, bu.name AS buyer_name, bu.category AS buyer_category
    FROM market_linkages ml
    JOIN businesses b ON b.id = ml.business_id
    JOIN buyers bu ON bu.id = ml.buyer_id
  `;
  const params = [];
  if (req.user.role === 'entrepreneur') {
    sql += ' WHERE b.owner_user_id = ?';
    params.push(req.user.id);
  }
  sql += ' ORDER BY ml.created_at DESC';
  return res.json({ linkages: db.prepare(sql).all(...params) });
});

router.post('/linkages', requireAuth, requireRole('adviser', 'programme_manager', 'director'), (req, res) => {
  const { businessId, buyerId, status = 'introduced', notes = '' } = req.body || {};
  if (!businessId || !buyerId) {
    return res.status(400).json({ error: 'businessId and buyerId are required.' });
  }

  const db = getDb();
  const biz = db.prepare('SELECT id, business_name FROM businesses WHERE id = ?').get(businessId);
  const buyer = db.prepare('SELECT id, name FROM buyers WHERE id = ?').get(buyerId);
  if (!biz || !buyer) {
    return res.status(404).json({ error: 'Business or Buyer not found.' });
  }

  const ins = db.prepare(`
    INSERT INTO market_linkages (business_id, buyer_id, status, notes, recorded_by)
    VALUES (?, ?, ?, ?, ?)
  `).run(biz.id, buyer.id, status, notes, req.user.id);

  const linkage = db.prepare('SELECT * FROM market_linkages WHERE id = ?').get(Number(ins.lastInsertRowid));
  logAudit({
    userId: req.user.id,
    userRole: req.user.role,
    action: 'MARKET_LINKAGE_CREATE',
    entityType: 'market_linkage',
    entityId: linkage.id,
    newValues: { business: biz.business_name, buyer: buyer.name, status }
  });

  return res.status(201).json({ linkage });
});

module.exports = router;
