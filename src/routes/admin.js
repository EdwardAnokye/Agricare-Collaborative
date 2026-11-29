const fs = require('node:fs');
const express = require('express');
const { getDb, BACKUP_DIR, backupDatabase, ensureDirs } = require('../db/database');
const { requireAuth, requireRole } = require('../middleware/auth');
const { hashPassword } = require('../utils/security');
const { logAudit } = require('../services/auditService');

const router = express.Router();

// NFR-01: User account & role management (Administrator + Director read)
router.get('/roles', requireAuth, requireRole('administrator', 'director'), (_req, res) => {
  const db = getDb();
  return res.json({ roles: db.prepare('SELECT * FROM roles ORDER BY id ASC').all() });
});

router.get('/users', requireAuth, requireRole('administrator', 'director'), (_req, res) => {
  const db = getDb();
  const users = db.prepare(`
    SELECT u.id, u.full_name, u.email, u.phone, u.is_active, u.created_at,
           r.id AS role_id, r.code AS role, r.name AS role_name
    FROM users u
    JOIN roles r ON r.id = u.role_id
    ORDER BY u.id ASC
  `).all();
  return res.json({ users });
});

router.post('/users', requireAuth, requireRole('administrator'), (req, res) => {
  const { fullName, email, phone, password, roleCode } = req.body || {};
  if (!fullName || !email || !password || !roleCode) {
    return res.status(400).json({ error: 'fullName, email, password, and roleCode are required.' });
  }

  const db = getDb();
  const role = db.prepare('SELECT * FROM roles WHERE code = ?').get(String(roleCode).trim());
  if (!role) {
    return res.status(400).json({ error: 'Invalid roleCode.' });
  }

  const existing = db.prepare('SELECT id FROM users WHERE lower(email) = lower(?)').get(String(email).trim());
  if (existing) {
    return res.status(409).json({ error: 'A user with this email already exists.' });
  }

  const ins = db.prepare(`
    INSERT INTO users (role_id, full_name, email, phone, password_hash)
    VALUES (?, ?, ?, ?, ?)
  `).run(role.id, String(fullName).trim(), String(email).trim().toLowerCase(), phone || null, hashPassword(password));

  const created = db.prepare(`
    SELECT u.id, u.full_name, u.email, u.phone, u.is_active, r.code AS role, r.name AS role_name
    FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = ?
  `).get(Number(ins.lastInsertRowid));

  logAudit({
    userId: req.user.id,
    userRole: req.user.role,
    action: 'ADMIN_USER_CREATE',
    entityType: 'user',
    entityId: created.id,
    newValues: { email: created.email, role: created.role }
  });

  return res.status(201).json({ user: created });
});

router.patch('/users/:id', requireAuth, requireRole('administrator'), (req, res) => {
  const db = getDb();
  const existing = db.prepare(`
    SELECT u.*, r.code AS role_code
    FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = ?
  `).get(req.params.id);

  if (!existing) {
    return res.status(404).json({ error: 'User not found.' });
  }

  const { fullName, phone, roleCode, isActive } = req.body || {};
  let nextRoleId = existing.role_id;
  if (roleCode) {
    const role = db.prepare('SELECT id FROM roles WHERE code = ?').get(roleCode);
    if (!role) return res.status(400).json({ error: 'Invalid roleCode.' });
    nextRoleId = role.id;
  }

  const nextActive = isActive !== undefined ? (isActive ? 1 : 0) : existing.is_active;

  db.prepare(`
    UPDATE users
    SET full_name = ?, phone = ?, role_id = ?, is_active = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(
    fullName ? String(fullName).trim() : existing.full_name,
    phone !== undefined ? phone : existing.phone,
    nextRoleId,
    nextActive,
    existing.id
  );

  const updated = db.prepare(`
    SELECT u.id, u.full_name, u.email, u.phone, u.is_active, r.code AS role, r.name AS role_name
    FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = ?
  `).get(existing.id);

  logAudit({
    userId: req.user.id,
    userRole: req.user.role,
    action: 'ADMIN_USER_UPDATE',
    entityType: 'user',
    entityId: existing.id,
    oldValues: { role: existing.role_code, is_active: existing.is_active },
    newValues: { role: updated.role, is_active: updated.is_active }
  });

  return res.json({ user: updated });
});

// NFR-07: Audit logs (read-only for administrator, programme_manager, director; advisers denied!)
router.get('/audit-logs', requireAuth, requireRole('administrator', 'programme_manager', 'director'), (req, res) => {
  const db = getDb();
  const limit = Math.min(200, Number(req.query.limit) || 50);
  const logs = db.prepare(`
    SELECT al.*, u.full_name AS user_name, u.email AS user_email
    FROM audit_logs al
    LEFT JOIN users u ON u.id = al.user_id
    ORDER BY al.id DESC
    LIMIT ?
  `).all(limit);

  return res.json({ auditLogs: logs });
});

router.delete('/audit-logs/:id', requireAuth, (_req, res) => {
  return res.status(403).json({ error: 'NFR-07: Audit logs are immutable and cannot be deleted.' });
});

// NFR-08: Backup & recovery
router.get('/backups', requireAuth, requireRole('administrator'), (_req, res) => {
  ensureDirs();
  const files = fs
    .readdirSync(BACKUP_DIR)
    .filter((f) => f.endsWith('.sqlite'))
    .sort()
    .reverse()
    .map((file) => {
      const stat = fs.statSync(`${BACKUP_DIR}/${file}`);
      return { file, sizeBytes: stat.size, createdAt: stat.mtime.toISOString() };
    });
  return res.json({ backups: files });
});

router.post('/backup', requireAuth, requireRole('administrator'), (req, res) => {
  const backup = backupDatabase('manual');
  logAudit({
    userId: req.user.id,
    userRole: req.user.role,
    action: 'SYSTEM_BACKUP_CREATED',
    entityType: 'backup',
    entityId: backup.file,
    newValues: { sizeBytes: backup.sizeBytes }
  });
  return res.status(201).json({ backup });
});

module.exports = router;
