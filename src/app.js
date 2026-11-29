const path = require('node:path');
const express = require('express');
const cookieParser = require('cookie-parser');
const { getDb } = require('./db/database');
const { seedDatabase } = require('./db/seed');
const { attachUser } = require('./middleware/auth');

const authRoutes = require('./routes/auth');
const knowledgeRoutes = require('./routes/knowledge');
const businessRoutes = require('./routes/businesses');
const buyerRoutes = require('./routes/buyers');
const caseRoutes = require('./routes/cases');
const documentRoutes = require('./routes/documents');
const appointmentRoutes = require('./routes/appointments');
const financeRoutes = require('./routes/finance');
const complaintRoutes = require('./routes/complaints');
const directorRoutes = require('./routes/director');
const notificationRoutes = require('./routes/notifications');
const adminRoutes = require('./routes/admin');

function createApp({ autoSeed = true } = {}) {
  if (autoSeed) {
    seedDatabase({ force: false });
  }

  const app = express();
  const rootDir = path.join(__dirname, '..');
  const startedAt = Date.now();

  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true }));
  app.use(cookieParser());
  app.use(attachUser);

  // NFR-06: Health and uptime endpoint
  app.get('/api/health', (_req, res) => {
    try {
      const db = getDb();
      const row = db.prepare('SELECT COUNT(*) AS businesses FROM businesses').get();
      return res.json({
        status: 'ok',
        uptimeSeconds: Math.round((Date.now() - startedAt) / 1000),
        database: 'connected',
        businessesCount: row.businesses,
        timestamp: new Date().toISOString()
      });
    } catch (err) {
      return res.status(500).json({ status: 'error', error: err.message });
    }
  });

  // Core API Modules (M1 - M5)
  app.use('/api/auth', authRoutes);
  app.use('/api/knowledge', knowledgeRoutes);
  app.use('/api/businesses', businessRoutes);
  app.use('/api/buyers', buyerRoutes);
  app.use('/api/cases', caseRoutes);
  app.use('/api/documents', documentRoutes);
  app.use('/api/appointments', appointmentRoutes);
  app.use('/api/finance', financeRoutes);
  app.use('/api/complaints', complaintRoutes);
  app.use('/api/director', directorRoutes);
  app.use('/api/notifications', notificationRoutes);
  app.use('/api/admin', adminRoutes);

  // Convenience top-level aliases matching frontend routes
  app.use('/api', directorRoutes); // exposes /api/approvals and /api/reports directly

  // Serve .php static HTML prototypes with text/html content-type
  app.get(/^\/adviser\/.*\.php$/, (req, res, next) => {
    const filePath = path.join(rootDir, req.path);
    res.type('text/html; charset=utf-8');
    res.sendFile(filePath, (err) => {
      if (err) next();
    });
  });

  // Support Logout link (<a href="../../index.php">) from adviser pages
  app.get('/index.php', (_req, res) => {
    res.clearCookie('abss_token');
    res.redirect('/');
  });

  app.get('/', (_req, res) => {
    res.sendFile(path.join(rootDir, 'public', 'index.html'));
  });

  // Expose frontend directories safely (data/ is intentionally NOT exposed)
  app.use('/public', express.static(path.join(rootDir, 'public')));
  app.use('/adviser', express.static(path.join(rootDir, 'adviser')));
  app.use('/AgriCare_Finance', express.static(path.join(rootDir, 'AgriCare_Finance')));
  app.use('/director', express.static(path.join(rootDir, 'director')));
  app.use('/js', express.static(path.join(rootDir, 'js')));
  app.use('/css', express.static(path.join(rootDir, 'css')));
  app.get('/styles.css', (_req, res) => {
    res.sendFile(path.join(rootDir, 'styles.css'));
  });

  // JSON error handler for API requests
  app.use('/api', (err, _req, res, _next) => {
    const status = err.status || 500;
    res.status(status).json({ error: err.message || 'Internal server error' });
  });

  return app;
}

module.exports = { createApp };
