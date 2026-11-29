const express = require('express');
const { getDb } = require('../db/database');
const { hashPassword, verifyPassword, signToken } = require('../utils/security');
const { requireAuth } = require('../middleware/auth');
const { logAudit } = require('../services/auditService');

const router = express.Router();

router.post('/login', (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required.' });
  }

  const db = getDb();
  const user = db.prepare(`
    SELECT u.id, u.full_name, u.email, u.phone, u.password_hash, u.is_active,
           r.id AS role_id, r.code AS role, r.name AS role_name
    FROM users u
    JOIN roles r ON r.id = u.role_id
    WHERE lower(u.email) = lower(?)
  `).get(String(email).trim());

  if (!user || !verifyPassword(password, user.password_hash)) {
    return res.status(401).json({ error: 'Invalid email or password.' });
  }

  if (!user.is_active) {
    return res.status(403).json({ error: 'Account is deactivated. Contact System Administrator.' });
  }

  const token = signToken({ userId: user.id, role: user.role });

  res.cookie('abss_token', token, {
    httpOnly: true,
    sameSite: 'lax',
    maxAge: 1000 * 60 * 60 * 12
  });

  logAudit({
    userId: user.id,
    userRole: user.role,
    action: 'USER_LOGIN',
    entityType: 'user',
    entityId: user.id,
    newValues: { email: user.email }
  });

  return res.json({
    token,
    user: {
      id: user.id,
      fullName: user.full_name,
      email: user.email,
      phone: user.phone,
      role: user.role,
      roleName: user.role_name
    }
  });
});

router.post('/register', (req, res) => {
  const { fullName, email, phone, password } = req.body || {};
  if (!fullName || !email || !password) {
    return res.status(400).json({ error: 'fullName, email, and password are required.' });
  }
  if (String(password).length < 8) {
    return res.status(400).json({ error: 'Password must be at least 8 characters.' });
  }

  const db = getDb();
  const existing = db.prepare('SELECT id FROM users WHERE lower(email) = lower(?)').get(String(email).trim());
  if (existing) {
    return res.status(409).json({ error: 'An account with this email already exists.' });
  }

  const entrepreneurRole = db.prepare("SELECT id, code, name FROM roles WHERE code = 'entrepreneur'").get();
  const result = db.prepare(`
    INSERT INTO users (role_id, full_name, email, phone, password_hash)
    VALUES (?, ?, ?, ?, ?)
  `).run(
    entrepreneurRole.id,
    String(fullName).trim(),
    String(email).trim().toLowerCase(),
    phone ? String(phone).trim() : null,
    hashPassword(password)
  );

  const userId = Number(result.lastInsertRowid);
  const token = signToken({ userId, role: 'entrepreneur' });

  res.cookie('abss_token', token, {
    httpOnly: true,
    sameSite: 'lax',
    maxAge: 1000 * 60 * 60 * 12
  });

  logAudit({
    userId,
    userRole: 'entrepreneur',
    action: 'ENTREPRENEUR_REGISTER',
    entityType: 'user',
    entityId: userId,
    newValues: { email: String(email).trim().toLowerCase() }
  });

  return res.status(201).json({
    token,
    user: {
      id: userId,
      fullName: String(fullName).trim(),
      email: String(email).trim().toLowerCase(),
      phone: phone ? String(phone).trim() : null,
      role: 'entrepreneur',
      roleName: entrepreneurRole.name
    }
  });
});

router.post('/logout', (req, res) => {
  if (req.user) {
    logAudit({
      userId: req.user.id,
      userRole: req.user.role,
      action: 'USER_LOGOUT',
      entityType: 'user',
      entityId: req.user.id
    });
  }
  res.clearCookie('abss_token');
  return res.json({ message: 'Logged out successfully.' });
});

router.get('/me', requireAuth, (req, res) => {
  return res.json({ user: req.user });
});

module.exports = router;
