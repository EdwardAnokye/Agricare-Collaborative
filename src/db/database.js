const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const DATA_DIR = process.env.ABSS_DATA_DIR || path.join(__dirname, '..', '..', 'data');
const DB_PATH = process.env.ABSS_DB_PATH || path.join(DATA_DIR, 'abss.sqlite');
const UPLOAD_DIR = process.env.ABSS_UPLOAD_DIR || path.join(DATA_DIR, 'uploads');
const BACKUP_DIR = process.env.ABSS_BACKUP_DIR || path.join(DATA_DIR, 'backups');

let dbInstance = null;

function ensureDirs() {
  for (const dir of [DATA_DIR, UPLOAD_DIR, BACKUP_DIR]) {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }
}

function getDb() {
  if (!dbInstance) {
    ensureDirs();
    dbInstance = new DatabaseSync(DB_PATH);
    dbInstance.exec('PRAGMA journal_mode = WAL;');
    dbInstance.exec('PRAGMA foreign_keys = ON;');
  }
  return dbInstance;
}

function closeDb() {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
}

function withTransaction(fn) {
  const db = getDb();
  db.exec('BEGIN IMMEDIATE;');
  try {
    const result = fn(db);
    db.exec('COMMIT;');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK;');
    } catch {
      // Ignore rollback errors
    }
    throw err;
  }
}

function backupDatabase(label = 'manual') {
  ensureDirs();
  const db = getDb();
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupFile = path.join(BACKUP_DIR, `abss-backup-${label}-${timestamp}.sqlite`);
  // Flush WAL into main DB before copying
  db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
  fs.copyFileSync(DB_PATH, backupFile);
  return {
    file: path.basename(backupFile),
    path: backupFile,
    sizeBytes: fs.statSync(backupFile).size,
    createdAt: new Date().toISOString()
  };
}

module.exports = {
  DATA_DIR,
  DB_PATH,
  UPLOAD_DIR,
  BACKUP_DIR,
  ensureDirs,
  getDb,
  closeDb,
  withTransaction,
  backupDatabase
};
