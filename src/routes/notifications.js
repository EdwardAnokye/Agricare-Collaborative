const express = require('express');
const { getDb } = require('../db/database');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

// FR-13: User notifications
router.get('/', requireAuth, (req, res) => {
  const db = getDb();
  const notifications = db.prepare(`
    SELECT n.*, c.case_ref
    FROM notifications n
    LEFT JOIN cases c ON c.id = n.case_id
    WHERE n.user_id = ?
    ORDER BY n.created_at DESC
    LIMIT 50
  `).all(req.user.id);

  const unreadCount = notifications.filter((n) => n.is_read === 0).length;
  return res.json({ unreadCount, notifications });
});

router.patch('/read-all', requireAuth, (req, res) => {
  const db = getDb();
  db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0').run(req.user.id);
  return res.json({ message: 'All notifications marked as read.' });
});

router.patch('/:id/read', requireAuth, (req, res) => {
  const db = getDb();
  const existing = db.prepare('SELECT id, user_id FROM notifications WHERE id = ?').get(req.params.id);
  if (!existing) {
    return res.status(404).json({ error: 'Notification not found.' });
  }
  if (existing.user_id !== req.user.id) {
    return res.status(403).json({ error: 'Forbidden.' });
  }
  db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ?').run(existing.id);
  return res.json({ message: 'Notification marked as read.' });
});

module.exports = router;
