const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// Configure isolated temporary DB/storage before loading app
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'abss-test-'));
process.env.ABSS_DATA_DIR = tmpDir;
process.env.ABSS_DB_PATH = path.join(tmpDir, 'abss-test.sqlite');
process.env.ABSS_UPLOAD_DIR = path.join(tmpDir, 'uploads');
process.env.ABSS_BACKUP_DIR = path.join(tmpDir, 'backups');

const { createApp } = require('../src/app');
const { getDb, closeDb } = require('../src/db/database');

let server;
let baseUrl;

async function req(method, urlPath, { token, body, formData } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload;
  if (formData) {
    payload = formData;
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(`${baseUrl}${urlPath}`, { method, headers, body: payload });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    // non-JSON response
  }
  return { status: res.status, headers: res.headers, text, json };
}

async function loginAs(email) {
  const res = await req('POST', '/api/auth/login', {
    body: { email, password: 'Password123!' }
  });
  assert.equal(res.status, 200, `Login failed for ${email}: ${res.text}`);
  return res.json.token;
}

test.before(async () => {
  const app = createApp({ autoSeed: true });
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

test.after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  closeDb();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('Health check and frontend static pages load cleanly without exposing data/', async () => {
  const health = await req('GET', '/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.json.status, 'ok');
  assert.ok(health.json.businessesCount >= 11);

  for (const p of [
    '/',
    '/adviser/dashboard.php',
    '/adviser/cases.php',
    '/adviser/case-details.php',
    '/adviser/appointments.php',
    '/AgriCare_Finance/index.html',
    '/director/dashboard.html',
    '/director/approvals.html',
    '/director/reports.html',
    '/public/workspace.html'
  ]) {
    const res = await req('GET', p);
    assert.equal(res.status, 200, `Expected 200 for ${p}`);
    assert.match(res.headers.get('content-type') || '', /text\/html/);
  }

  const cssRes = await req('GET', '/css/style.css');
  assert.equal(cssRes.status, 200);

  for (const asset of [
    '/js/vibrant-ui.js',
    '/public/images/hero-greenery.jpg',
    '/public/images/cocoa-nursery.jpg',
    '/public/images/fresh-produce.jpg'
  ]) {
    const assetRes = await req('GET', asset);
    assert.equal(assetRes.status, 200, `Expected 200 for ${asset}`);
  }

  // Security check: data directory is never statically exposed
  const leakedDb = await req('GET', '/data/abss.sqlite');
  assert.equal(leakedDb.status, 404);
});

test('NFR-01: Authentication and Role-Based Access Control enforcement', async () => {
  const unauth = await req('GET', '/api/cases');
  assert.equal(unauth.status, 401);

  const adviserToken = await loginAs('adviser@agricare.org');
  const adminToken = await loginAs('admin@agricare.org');
  const kwameToken = await loginAs('kwame@example.com');
  const abenaToken = await loginAs('abena@example.com');

  // Adviser cannot record finance payments or read/delete audit logs (NFR-07)
  const advPay = await req('POST', '/api/finance/payments', {
    token: adviserToken,
    body: { caseRef: 'REQ-0452', method: 'Cash' }
  });
  assert.equal(advPay.status, 403);

  const advAudit = await req('GET', '/api/admin/audit-logs', { token: adviserToken });
  assert.equal(advAudit.status, 403);

  // Administrator has None access on business profiles (Section 3.1)
  const adminBiz = await req('GET', '/api/businesses', { token: adminToken });
  assert.equal(adminBiz.status, 403);

  // Entrepreneur cannot access another entrepreneur's case
  const kwameCases = await req('GET', '/api/cases', { token: kwameToken });
  assert.equal(kwameCases.status, 200);
  const abenaReadKwameCase = await req('GET', '/api/cases/ABSS-2026-001', { token: abenaToken });
  assert.equal(abenaReadKwameCase.status, 403);
});

test('FR-01, FR-02, FR-03, FR-04, NFR-02: Consent, Fee Disclosure, Case Submission & Document Upload', async () => {
  const kwameToken = await loginAs('kwame@example.com');

  const svcRes = await req('GET', '/api/knowledge/services', { token: kwameToken });
  assert.equal(svcRes.status, 200);
  assert.ok(svcRes.json.services.length >= 4);
  const fdaSvc = svcRes.json.services.find((s) => s.code === 'FDA_CERT');
  assert.equal(fdaSvc.fees.totalFee, 200);

  // NFR-02: Missing consent blocked
  const noConsent = await req('POST', '/api/businesses', {
    token: kwameToken,
    body: {
      businessName: 'Consentless Farm',
      districtId: 1,
      valueChainId: 1,
      location: 'Akuapem',
      contactNumber: '0241112222',
      consentGiven: false
    }
  });
  assert.equal(noConsent.status, 400);

  const withConsent = await req('POST', '/api/businesses', {
    token: kwameToken,
    body: {
      businessName: 'Kwame Honey Processing',
      districtId: 1,
      valueChainId: 3,
      location: 'Aburi',
      contactNumber: '0241112222',
      consentGiven: true
    }
  });
  assert.equal(withConsent.status, 201);
  const bizId = withConsent.json.business.id;

  // FR-02: Cannot open case without fee acknowledgement
  const noFeeAck = await req('POST', '/api/cases', {
    token: kwameToken,
    body: { businessId: bizId, serviceId: fdaSvc.id, description: 'Honey FDA license', feeAcknowledged: false }
  });
  assert.equal(noFeeAck.status, 400);

  const createdCase = await req('POST', '/api/cases', {
    token: kwameToken,
    body: {
      businessId: bizId,
      serviceId: fdaSvc.id,
      description: 'Honey FDA Progressive License',
      feeAcknowledged: true,
      feeShownAt: fdaSvc.fees.feeShownAt
    }
  });
  assert.equal(createdCase.status, 201);
  const caseRef = createdCase.json.case.case_ref;
  assert.equal(createdCase.json.case.status_code, 'SUBMITTED');

  // FR-04: Upload 1 of 3 mandatory docs -> completeness incomplete -> ACTION_REQUIRED
  const fd = new FormData();
  fd.append('documentTypeCode', 'NATIONAL_ID');
  fd.append('file', new Blob(['%PDF-1.4 dummy'], { type: 'application/pdf' }), 'ghana-card.pdf');
  const uploadRes = await req('POST', `/api/documents/cases/${caseRef}`, {
    token: kwameToken,
    formData: fd
  });
  assert.equal(uploadRes.status, 201);
  assert.equal(uploadRes.json.completenessCheck.result, 'incomplete');
  assert.equal(uploadRes.json.completenessCheck.statusCode, 'ACTION_REQUIRED');
});

test('FR-05, FR-06, FR-11: Adviser Notes, Case Status, Document View & Advice Approval Gate', async () => {
  const adviserToken = await loginAs('adviser@agricare.org');
  const kwameToken = await loginAs('kwame@example.com');

  const dash = await req('GET', '/api/cases/adviser-dashboard', { token: adviserToken });
  assert.equal(dash.status, 200);
  assert.ok(dash.json.stats.total >= 1);

  const docRes = await req('GET', '/api/documents/1/file', { token: adviserToken });
  assert.equal(docRes.status, 200);
  assert.match(docRes.headers.get('content-type') || '', /application\/pdf/);

  const notesRes = await req('POST', '/api/cases/ABSS-2026-001/notes', {
    token: adviserToken,
    body: { notes: 'Verified Ghana Card and RGD Form A.' }
  });
  assert.equal(notesRes.status, 200);

  const statusRes = await req('PATCH', '/api/cases/ABSS-2026-001/status', {
    token: adviserToken,
    body: { status: 'In Progress' }
  });
  assert.equal(statusRes.status, 200);
  assert.equal(statusRes.json.case.status_code, 'UNDER_REVIEW');

  // FR-11: Draft advice cannot be released until adviser approves it
  const draftRes = await req('POST', '/api/cases/ABSS-2026-001/advice', {
    token: adviserToken,
    body: { content: 'Proceed to RGD Accra counter with signed Form A.' }
  });
  assert.equal(draftRes.status, 201);
  const adviceId = draftRes.json.advice.id;

  const blockedRelease = await req('POST', `/api/cases/ABSS-2026-001/advice/${adviceId}/release`, {
    token: adviserToken
  });
  assert.equal(blockedRelease.status, 400);

  const approveRes = await req('POST', `/api/cases/ABSS-2026-001/advice/${adviceId}/approve`, {
    token: adviserToken,
    body: { decision: 'approved' }
  });
  assert.equal(approveRes.status, 200);

  const released = await req('POST', `/api/cases/ABSS-2026-001/advice/${adviceId}/release`, {
    token: adviserToken
  });
  assert.equal(released.status, 200);
  assert.ok(released.json.advice.released_at);

  const kwameView = await req('GET', '/api/cases/ABSS-2026-001', { token: kwameToken });
  assert.equal(kwameView.status, 200);
  assert.ok(kwameView.json.adviceRecords.some((a) => a.id === adviceId));
});

test('FR-15: Appointment Scheduling, Double-Booking Prevention, and Cancellation', async () => {
  const adviserToken = await loginAs('adviser@agricare.org');

  const createAppt = await req('POST', '/api/appointments', {
    token: adviserToken,
    body: {
      businessName: 'GreenHarvest Farms',
      appointmentType: 'Business Advisory',
      date: '2026-12-10',
      time: '15:00',
      location: 'Office Meeting',
      notes: 'Follow-up'
    }
  });
  assert.equal(createAppt.status, 201);
  const apptId = createAppt.json.appointment.id;

  // Double-booking at same date & time must fail with 409
  const doubleBook = await req('POST', '/api/appointments', {
    token: adviserToken,
    body: {
      businessName: 'AgroFresh Ltd.',
      appointmentType: 'Certification Consultation',
      date: '2026-12-10',
      time: '15:00',
      location: 'Virtual Meeting'
    }
  });
  assert.equal(doubleBook.status, 409);

  const cancelAppt = await req('PATCH', `/api/appointments/${apptId}/cancel`, { token: adviserToken });
  assert.equal(cancelAppt.status, 200);
  assert.equal(cancelAppt.json.appointment.status, 'cancelled');
});

test('FR-07, FR-08, NFR-07: Finance Payments, Unique Receipts, Reversals & DB Immutability Triggers', async () => {
  const financeToken = await loginAs('finance@agricare.org');

  const payRes = await req('POST', '/api/finance/payments', {
    token: financeToken,
    body: { caseRef: 'REQ-0452', method: 'Mobile Money' }
  });
  assert.equal(payRes.status, 201);
  assert.match(payRes.json.payment.receipt, /^RCT-/);
  const txnId = payRes.json.payment.transactionId;

  // Duplicate payment rejected
  const dupPay = await req('POST', '/api/finance/payments', {
    token: financeToken,
    body: { caseRef: 'REQ-0452', method: 'Cash' }
  });
  assert.equal(dupPay.status, 409);

  // API blocks edit/delete of fee transactions
  const editBlocked = await req('PUT', `/api/finance/transactions/${txnId}`, {
    token: financeToken,
    body: { amount: 1 }
  });
  assert.equal(editBlocked.status, 403);

  // SQLite trigger blocks direct UPDATE/DELETE on fee_transactions & audit_logs
  const db = getDb();
  assert.throws(() => {
    db.prepare('UPDATE fee_transactions SET amount = 0 WHERE id = ?').run(txnId);
  }, /NFR-07/);
  assert.throws(() => {
    db.prepare('DELETE FROM audit_logs WHERE id = 1').run();
  }, /NFR-07/);

  // Reversal creates new row instead of mutating
  const revRes = await req('POST', '/api/finance/reversals', {
    token: financeToken,
    body: { transactionId: txnId, reason: 'Duplicate mobile money entry' }
  });
  assert.equal(revRes.status, 201);
  assert.equal(revRes.json.reversal.reverses_transaction_id, txnId);

  const csvRes = await req('GET', '/api/finance/export.csv', { token: financeToken });
  assert.equal(csvRes.status, 200);
  assert.match(csvRes.text, /REQ-0452/);
});

test('FR-10, FR-12, FR-16, FR-17, NFR-08: Director Approvals, Reports, Complaints, Guidance & Backup', async () => {
  const directorToken = await loginAs('director@agricare.org');
  const complianceToken = await loginAs('compliance@agricare.org');
  const kwameToken = await loginAs('kwame@example.com');
  const managerToken = await loginAs('manager@agricare.org');
  const adminToken = await loginAs('admin@agricare.org');

  // Director dashboard, approvals, and reports
  const dirDash = await req('GET', '/api/director/dashboard?period=six', { token: directorToken });
  assert.equal(dirDash.status, 200);
  assert.equal(dirDash.json.monthlyTrend.length, 6);

  const appDec = await req('POST', '/api/approvals/REQ-002/decision', {
    token: directorToken,
    body: { decision: 'Approved', comments: 'Meets pilot criteria' }
  });
  assert.equal(appDec.status, 200);
  assert.equal(appDec.json.application.status, 'Approved');

  const rep = await req('GET', '/api/reports?period=year&service=all', { token: managerToken });
  assert.equal(rep.status, 200);
  assert.ok(rep.json.report.totalCases >= 10);

  // FR-16: Complaint submission and resolution tracking
  const cmpRes = await req('POST', '/api/complaints', {
    token: kwameToken,
    body: {
      businessId: 1,
      category: 'fee',
      subject: 'Verify RGD filing receipt',
      description: 'Confirming official vs service fee split.'
    }
  });
  assert.equal(cmpRes.status, 201);
  const cmpRef = cmpRes.json.complaint.complaint_ref;

  const cmpAct = await req('POST', `/api/complaints/${cmpRef}/actions`, {
    token: managerToken,
    body: { actionTaken: 'Issued official breakdown to entrepreneur', newStatus: 'resolved' }
  });
  assert.equal(cmpAct.status, 200);
  assert.equal(cmpAct.json.complaint.status, 'resolved');

  // FR-12: Compliance updates guidance + audited
  const updGuid = await req('PUT', '/api/knowledge/guidance/1', {
    token: complianceToken,
    body: { stepTitle: 'Verify Business Name Availability (RGD Portal)' }
  });
  assert.equal(updGuid.status, 200);

  // NFR-08: Backup
  const bkp = await req('POST', '/api/admin/backup', { token: adminToken });
  assert.equal(bkp.status, 201);
  assert.ok(fs.existsSync(bkp.json.backup.path));
});
