const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const multer = require('multer');
const { getDb, UPLOAD_DIR, ensureDirs } = require('../db/database');
const { requireAuth, requireRole } = require('../middleware/auth');
const { logAudit, logCaseActivity } = require('../services/auditService');
const { findCaseByRefOrId, runDocumentCompletenessCheck } = require('../services/caseService');

const router = express.Router();

const ALLOWED_EXTENSIONS = new Set(['.pdf', '.png', '.jpg', '.jpeg', '.doc', '.docx']);
const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5 MB limit per Section 2.3

ensureDirs();

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    ensureDirs();
    cb(null, UPLOAD_DIR);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const base = path.basename(file.originalname || 'document', ext).replace(/[^a-zA-Z0-9_-]/g, '_');
    cb(null, `${Date.now()}-${base}${ext}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: MAX_FILE_SIZE },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      return cb(new Error('Unsupported file type. Allowed: PDF, PNG, JPG, DOC, DOCX.'));
    }
    return cb(null, true);
  }
});

// Upload document for a case (FR-04, NFR-02)
router.post(
  '/cases/:refOrId',
  requireAuth,
  requireRole('entrepreneur', 'adviser'),
  (req, res, next) => {
    upload.single('file')(req, res, (err) => {
      if (err) {
        return res.status(400).json({ error: err.message || 'File upload failed.' });
      }
      return next();
    });
  },
  (req, res) => {
    const caseRecord = findCaseByRefOrId(req.params.refOrId);
    if (!caseRecord) {
      if (req.file && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
      return res.status(404).json({ error: 'Support case not found.' });
    }
    if (req.user.role === 'entrepreneur' && caseRecord.owner_user_id !== req.user.id) {
      if (req.file && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
      return res.status(403).json({ error: 'Forbidden: cannot upload to another business case.' });
    }
    if (!req.file) {
      return res.status(400).json({ error: 'A document file is required (field name: file).' });
    }

    const db = getDb();
    const { documentTypeId, documentTypeCode } = req.body || {};
    const docType = db.prepare('SELECT * FROM document_types WHERE id = ? OR code = ?').get(
      documentTypeId || '',
      documentTypeCode || ''
    );
    if (!docType) {
      if (fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
      return res.status(400).json({ error: 'Valid documentTypeId or documentTypeCode is required.' });
    }

    const ins = db.prepare(`
      INSERT INTO documents (case_id, business_id, document_type_id, file_name, file_path, mime_type, file_size, is_readable, review_status, uploaded_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, 1, 'pending', ?)
    `).run(
      caseRecord.id,
      caseRecord.business_id,
      docType.id,
      req.file.originalname,
      req.file.path,
      req.file.mimetype || 'application/octet-stream',
      req.file.size,
      req.user.id
    );

    const docId = Number(ins.lastInsertRowid);
    logCaseActivity({
      caseId: caseRecord.id,
      userId: req.user.id,
      activityType: 'DOCUMENT_UPLOAD',
      summary: `Uploaded ${docType.name} (${req.file.originalname})`
    });
    logAudit({
      userId: req.user.id,
      userRole: req.user.role,
      action: 'DOCUMENT_UPLOAD',
      entityType: 'document',
      entityId: docId,
      caseId: caseRecord.id,
      newValues: { fileName: req.file.originalname, documentType: docType.code, size: req.file.size }
    });

    const check = runDocumentCompletenessCheck(caseRecord.id, req.user);
    const createdDoc = db.prepare('SELECT * FROM documents WHERE id = ?').get(docId);

    return res.status(201).json({ document: createdDoc, completenessCheck: check });
  }
);

// View / download document securely (powers "View Document" on adviser/case-details.php)
router.get('/:id/file', requireAuth, requireRole('entrepreneur', 'adviser', 'compliance', 'director'), (req, res) => {
  const db = getDb();
  const doc = db.prepare(`
    SELECT d.*, b.owner_user_id
    FROM documents d
    JOIN businesses b ON b.id = d.business_id
    WHERE d.id = ?
  `).get(req.params.id);

  if (!doc) {
    return res.status(404).json({ error: 'Document not found.' });
  }
  if (req.user.role === 'entrepreneur' && doc.owner_user_id !== req.user.id) {
    return res.status(403).json({ error: 'Forbidden.' });
  }
  if (!fs.existsSync(doc.file_path)) {
    return res.status(404).json({ error: 'Document file is missing from storage.' });
  }

  res.setHeader('Content-Type', doc.mime_type || 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${path.basename(doc.file_name)}"`);
  return res.sendFile(path.resolve(doc.file_path));
});

// Adviser / Compliance marks a document's review status & readability
router.patch('/:id/review', requireAuth, requireRole('adviser', 'compliance'), (req, res) => {
  const { reviewStatus, isReadable } = req.body || {};
  if (reviewStatus && !['pending', 'complete', 'missing', 'rejected'].includes(reviewStatus)) {
    return res.status(400).json({ error: 'Invalid reviewStatus.' });
  }

  const db = getDb();
  const doc = db.prepare('SELECT * FROM documents WHERE id = ?').get(req.params.id);
  if (!doc) {
    return res.status(404).json({ error: 'Document not found.' });
  }

  const nextReviewStatus = reviewStatus || doc.review_status;
  const nextReadable = isReadable !== undefined ? (isReadable ? 1 : 0) : doc.is_readable;

  db.prepare('UPDATE documents SET review_status = ?, is_readable = ? WHERE id = ?').run(
    nextReviewStatus,
    nextReadable,
    doc.id
  );

  logAudit({
    userId: req.user.id,
    userRole: req.user.role,
    action: 'DOCUMENT_REVIEW_UPDATE',
    entityType: 'document',
    entityId: doc.id,
    caseId: doc.case_id,
    oldValues: { review_status: doc.review_status, is_readable: doc.is_readable },
    newValues: { review_status: nextReviewStatus, is_readable: nextReadable }
  });

  const check = runDocumentCompletenessCheck(doc.case_id, req.user);
  return res.json({
    document: db.prepare('SELECT * FROM documents WHERE id = ?').get(doc.id),
    completenessCheck: check
  });
});

module.exports = router;
