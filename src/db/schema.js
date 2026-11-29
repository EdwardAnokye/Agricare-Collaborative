const { getDb } = require('./database');

const SCHEMA_SQL = `
-- ============================================================
-- D7: User Accounts and Roles (NFR-01)
-- ============================================================
CREATE TABLE IF NOT EXISTS roles (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT
);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  role_id INTEGER NOT NULL REFERENCES roles(id),
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  phone TEXT,
  password_hash TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ============================================================
-- D1: Business Profiles and Buyer Directory (FR-14, FR-17)
-- ============================================================
CREATE TABLE IF NOT EXISTS districts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  region TEXT NOT NULL,
  is_pilot INTEGER NOT NULL DEFAULT 1 CHECK (is_pilot IN (0, 1))
);

CREATE TABLE IF NOT EXISTS value_chains (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  is_priority INTEGER NOT NULL DEFAULT 1 CHECK (is_priority IN (0, 1))
);

CREATE TABLE IF NOT EXISTS businesses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  business_ref TEXT NOT NULL UNIQUE,
  owner_user_id INTEGER NOT NULL REFERENCES users(id),
  district_id INTEGER NOT NULL REFERENCES districts(id),
  value_chain_id INTEGER NOT NULL REFERENCES value_chains(id),
  business_name TEXT NOT NULL,
  owner_name TEXT NOT NULL,
  business_type TEXT NOT NULL DEFAULT 'Agricultural Enterprise',
  location TEXT NOT NULL,
  contact_number TEXT NOT NULL,
  email TEXT NOT NULL,
  consent_given INTEGER NOT NULL CHECK (consent_given = 1),
  consent_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS buyers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  district_id INTEGER REFERENCES districts(id),
  contact_person TEXT,
  contact_phone TEXT,
  contact_email TEXT,
  requirements TEXT,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS buyer_value_chains (
  buyer_id INTEGER NOT NULL REFERENCES buyers(id) ON DELETE CASCADE,
  value_chain_id INTEGER NOT NULL REFERENCES value_chains(id) ON DELETE CASCADE,
  PRIMARY KEY (buyer_id, value_chain_id)
);

CREATE TABLE IF NOT EXISTS market_linkages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  business_id INTEGER NOT NULL REFERENCES businesses(id),
  buyer_id INTEGER NOT NULL REFERENCES buyers(id),
  status TEXT NOT NULL DEFAULT 'proposed' CHECK (status IN ('proposed', 'introduced', 'negotiating', 'active', 'closed')),
  notes TEXT,
  recorded_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ============================================================
-- D6: Knowledge Base (FR-01, FR-02, FR-12, NFR-09)
-- ============================================================
CREATE TABLE IF NOT EXISTS agencies (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT
);

CREATE TABLE IF NOT EXISTS services (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  agency_id INTEGER NOT NULL REFERENCES agencies(id),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  description TEXT,
  estimated_days INTEGER NOT NULL DEFAULT 7,
  requires_compliance INTEGER NOT NULL DEFAULT 0 CHECK (requires_compliance IN (0, 1)),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1))
);

CREATE TABLE IF NOT EXISTS service_fees (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  service_id INTEGER NOT NULL REFERENCES services(id),
  fee_type TEXT NOT NULL CHECK (fee_type IN ('official_agency_fee', 'agricare_service_charge')),
  label TEXT NOT NULL,
  amount REAL NOT NULL CHECK (amount >= 0),
  effective_from TEXT NOT NULL DEFAULT (datetime('now')),
  effective_to TEXT,
  updated_by INTEGER REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS document_types (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT
);

CREATE TABLE IF NOT EXISTS service_requirements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  service_id INTEGER NOT NULL REFERENCES services(id),
  document_type_id INTEGER NOT NULL REFERENCES document_types(id),
  is_mandatory INTEGER NOT NULL DEFAULT 1 CHECK (is_mandatory IN (0, 1)),
  notes TEXT,
  UNIQUE (service_id, document_type_id)
);

CREATE TABLE IF NOT EXISTS regulatory_guidance (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  service_id INTEGER NOT NULL REFERENCES services(id),
  step_number INTEGER NOT NULL,
  step_title TEXT NOT NULL,
  instructions TEXT NOT NULL,
  updated_by INTEGER REFERENCES users(id),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ============================================================
-- D2: Case Records (FR-03, 05, 06, 11, 13, 15)
-- ============================================================
CREATE TABLE IF NOT EXISTS case_statuses (
  code TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  display_bucket TEXT NOT NULL CHECK (display_bucket IN ('pending', 'progress', 'completed', 'rejected')),
  sort_order INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS cases (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  case_ref TEXT NOT NULL UNIQUE,
  business_id INTEGER NOT NULL REFERENCES businesses(id),
  service_id INTEGER NOT NULL REFERENCES services(id),
  assigned_adviser_id INTEGER REFERENCES users(id),
  status_code TEXT NOT NULL DEFAULT 'SUBMITTED' REFERENCES case_statuses(code),
  approval_status TEXT NOT NULL DEFAULT 'Pending' CHECK (approval_status IN ('Pending', 'Approved', 'Rejected')),
  description TEXT,
  adviser_notes TEXT,
  fee_total_shown REAL NOT NULL CHECK (fee_total_shown >= 0),
  fee_shown_at TEXT NOT NULL,
  staff_hours REAL NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at TEXT
);

CREATE TABLE IF NOT EXISTS case_status_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  case_id INTEGER NOT NULL REFERENCES cases(id),
  old_status TEXT REFERENCES case_statuses(code),
  new_status TEXT NOT NULL REFERENCES case_statuses(code),
  changed_by INTEGER NOT NULL REFERENCES users(id),
  reason TEXT,
  changed_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS case_activities (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  case_id INTEGER NOT NULL REFERENCES cases(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  activity_type TEXT NOT NULL,
  summary TEXT NOT NULL,
  details TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS advice_records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  case_id INTEGER NOT NULL REFERENCES cases(id),
  author_id INTEGER NOT NULL REFERENCES users(id),
  content TEXT NOT NULL,
  requires_compliance INTEGER NOT NULL DEFAULT 0 CHECK (requires_compliance IN (0, 1)),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'pending_compliance', 'pending_approval', 'approved', 'rejected')),
  rejection_reason TEXT,
  approved_by INTEGER REFERENCES users(id),
  approved_at TEXT,
  released_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (released_at IS NULL OR (status = 'approved' AND approved_by IS NOT NULL AND approved_at IS NOT NULL))
);

CREATE TABLE IF NOT EXISTS compliance_reviews (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  case_id INTEGER NOT NULL REFERENCES cases(id),
  advice_id INTEGER REFERENCES advice_records(id),
  reviewer_id INTEGER NOT NULL REFERENCES users(id),
  decision TEXT NOT NULL CHECK (decision IN ('compliant', 'action_required', 'rejected')),
  comments TEXT NOT NULL,
  reviewed_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS appointments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  case_id INTEGER REFERENCES cases(id),
  business_id INTEGER NOT NULL REFERENCES businesses(id),
  adviser_id INTEGER NOT NULL REFERENCES users(id),
  appointment_type TEXT NOT NULL,
  appointment_date TEXT NOT NULL,
  appointment_time TEXT NOT NULL,
  location TEXT NOT NULL,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'completed', 'cancelled')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Prevent an adviser from holding two active scheduled appointments at the same date & time
CREATE UNIQUE INDEX IF NOT EXISTS idx_appointments_no_double_booking
ON appointments(adviser_id, appointment_date, appointment_time)
WHERE status = 'scheduled';

CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id),
  case_id INTEGER REFERENCES cases(id),
  channel TEXT NOT NULL DEFAULT 'in_app' CHECK (channel IN ('in_app', 'sms', 'email')),
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  is_read INTEGER NOT NULL DEFAULT 0 CHECK (is_read IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ============================================================
-- D3: Document Repository (FR-04)
-- ============================================================
CREATE TABLE IF NOT EXISTS documents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  case_id INTEGER NOT NULL REFERENCES cases(id),
  business_id INTEGER NOT NULL REFERENCES businesses(id),
  document_type_id INTEGER NOT NULL REFERENCES document_types(id),
  file_name TEXT NOT NULL,
  file_path TEXT NOT NULL,
  mime_type TEXT NOT NULL DEFAULT 'application/pdf',
  file_size INTEGER NOT NULL DEFAULT 0 CHECK (file_size <= 5242880),
  is_readable INTEGER NOT NULL DEFAULT 1 CHECK (is_readable IN (0, 1)),
  review_status TEXT NOT NULL DEFAULT 'pending' CHECK (review_status IN ('pending', 'complete', 'missing', 'rejected')),
  uploaded_by INTEGER NOT NULL REFERENCES users(id),
  uploaded_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS document_checks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  case_id INTEGER NOT NULL REFERENCES cases(id),
  result TEXT NOT NULL CHECK (result IN ('complete', 'incomplete')),
  missing_items TEXT NOT NULL DEFAULT '[]',
  checked_by INTEGER REFERENCES users(id),
  checked_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ============================================================
-- D4: Fee and Complaint Ledger (FR-07, FR-08, FR-16, NFR-07)
-- ============================================================
CREATE TABLE IF NOT EXISTS fee_transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  case_id INTEGER NOT NULL REFERENCES cases(id),
  business_id INTEGER NOT NULL REFERENCES businesses(id),
  txn_type TEXT NOT NULL CHECK (txn_type IN ('charge', 'payment', 'reversal')),
  amount REAL NOT NULL CHECK (amount >= 0),
  service_charge REAL NOT NULL DEFAULT 0,
  processing_fee REAL NOT NULL DEFAULT 0,
  payment_method TEXT,
  reason TEXT NOT NULL,
  recorded_by INTEGER NOT NULL REFERENCES users(id),
  recorded_at TEXT NOT NULL DEFAULT (datetime('now')),
  reverses_transaction_id INTEGER REFERENCES fee_transactions(id),
  CHECK (txn_type != 'reversal' OR reverses_transaction_id IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS receipts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  receipt_no TEXT NOT NULL UNIQUE,
  transaction_id INTEGER NOT NULL UNIQUE REFERENCES fee_transactions(id),
  issued_by INTEGER NOT NULL REFERENCES users(id),
  issued_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS complaints (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  complaint_ref TEXT NOT NULL UNIQUE,
  business_id INTEGER NOT NULL REFERENCES businesses(id),
  case_id INTEGER REFERENCES cases(id),
  category TEXT NOT NULL CHECK (category IN ('fee', 'service', 'other')),
  subject TEXT NOT NULL,
  description TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'under_investigation', 'resolved', 'closed')),
  submitted_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS complaint_actions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  complaint_id INTEGER NOT NULL REFERENCES complaints(id),
  action_taken TEXT NOT NULL,
  new_status TEXT NOT NULL CHECK (new_status IN ('open', 'under_investigation', 'resolved', 'closed')),
  performed_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ============================================================
-- D5: Audit Log (FR-09, FR-12, NFR-07)
-- ============================================================
CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER REFERENCES users(id),
  user_role TEXT,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  case_id INTEGER REFERENCES cases(id),
  old_values TEXT,
  new_values TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ============================================================
-- NFR-07: Append-Only Immutability Triggers
-- Fee records, receipts, status history, case activities, and
-- audit logs cannot be updated or deleted.
-- ============================================================
CREATE TRIGGER IF NOT EXISTS trg_fee_transactions_no_update
BEFORE UPDATE ON fee_transactions
BEGIN
  SELECT RAISE(ABORT, 'NFR-07: fee_transactions records are append-only and cannot be updated; record a reversal instead.');
END;

CREATE TRIGGER IF NOT EXISTS trg_fee_transactions_no_delete
BEFORE DELETE ON fee_transactions
BEGIN
  SELECT RAISE(ABORT, 'NFR-07: fee_transactions records are append-only and cannot be deleted.');
END;

CREATE TRIGGER IF NOT EXISTS trg_receipts_no_update
BEFORE UPDATE ON receipts
BEGIN
  SELECT RAISE(ABORT, 'NFR-07: receipts cannot be updated.');
END;

CREATE TRIGGER IF NOT EXISTS trg_receipts_no_delete
BEFORE DELETE ON receipts
BEGIN
  SELECT RAISE(ABORT, 'NFR-07: receipts cannot be deleted.');
END;

CREATE TRIGGER IF NOT EXISTS trg_case_status_history_no_update
BEFORE UPDATE ON case_status_history
BEGIN
  SELECT RAISE(ABORT, 'NFR-07: case_status_history cannot be updated.');
END;

CREATE TRIGGER IF NOT EXISTS trg_case_status_history_no_delete
BEFORE DELETE ON case_status_history
BEGIN
  SELECT RAISE(ABORT, 'NFR-07: case_status_history cannot be deleted.');
END;

CREATE TRIGGER IF NOT EXISTS trg_case_activities_no_update
BEFORE UPDATE ON case_activities
BEGIN
  SELECT RAISE(ABORT, 'NFR-07: case_activities cannot be updated.');
END;

CREATE TRIGGER IF NOT EXISTS trg_case_activities_no_delete
BEFORE DELETE ON case_activities
BEGIN
  SELECT RAISE(ABORT, 'NFR-07: case_activities cannot be deleted.');
END;

CREATE TRIGGER IF NOT EXISTS trg_audit_logs_no_update
BEFORE UPDATE ON audit_logs
BEGIN
  SELECT RAISE(ABORT, 'NFR-07: audit_logs are immutable and cannot be updated.');
END;

CREATE TRIGGER IF NOT EXISTS trg_audit_logs_no_delete
BEFORE DELETE ON audit_logs
BEGIN
  SELECT RAISE(ABORT, 'NFR-07: audit_logs are immutable and cannot be deleted.');
END;
`;

function initSchema() {
  const db = getDb();
  db.exec(SCHEMA_SQL);
}

module.exports = {
  initSchema,
  SCHEMA_SQL
};
