const { getDb } = require('../db/database');
const { verifyToken } = require('../utils/security');

function extractToken(req) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  if (req.cookies && req.cookies.abss_token) {
    return req.cookies.abss_token;
  }
  return null;
}

function attachUser(req, _res, next) {
  const token = extractToken(req);
  if (!token) {
    req.user = null;
    return next();
  }
  const payload = verifyToken(token);
  if (!payload || !payload.userId) {
    req.user = null;
    return next();
  }

  const db = getDb();
  const user = db.prepare(`
    SELECT u.id, u.full_name, u.email, u.phone, u.is_active,
           r.id AS role_id, r.code AS role, r.name AS role_name
    FROM users u
    JOIN roles r ON r.id = u.role_id
    WHERE u.id = ?
  `).get(payload.userId);

  if (!user || !user.is_active) {
    req.user = null;
    return next();
  }

  req.user = {
    id: user.id,
    fullName: user.full_name,
    email: user.email,
    phone: user.phone,
    roleId: user.role_id,
    role: user.role,
    roleName: user.role_name
  };
  return next();
}

function requireAuth(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ error: 'Authentication required. Please log in.' });
  }
  return next();
}

function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required. Please log in.' });
    }
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        error: 'Forbidden: your role does not have permission for this action.',
        requiredRoles: allowedRoles,
        currentRole: req.user.role
      });
    }
    return next();
  };
}

module.exports = {
  extractToken,
  attachUser,
  requireAuth,
  requireRole
};
