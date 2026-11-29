const express = require('express');
const { getDb, withTransaction } = require('../db/database');
const { requireAuth, requireRole } = require('../middleware/auth');
const { logAudit, logCaseActivity, createNotification } = require('../services/auditService');

const router = express.Router();

function computeReportMetrics(db, { period = 'year', service = 'all' } = {}) {
  let dateFilterSql = '';
  if (period === 'six') {
    dateFilterSql = " AND date(c.created_at) >= date('now', '-6 months')";
  } else if (period === 'three') {
    dateFilterSql = " AND date(c.created_at) >= date('now', '-3 months')";
  }

  let serviceFilterSql = '';
  const params = [];
  if (service && service !== 'all') {
    serviceFilterSql = ' AND (lower(s.category) = ? OR lower(s.name) LIKE ?)';
    params.push(String(service).toLowerCase(), `%${String(service).toLowerCase()}%`);
  }

  const cases = db.prepare(`
    SELECT c.*, s.name AS service_name, s.category AS service_category,
           cs.display_bucket, vc.name AS value_chain_name
    FROM cases c
    JOIN businesses b ON b.id = c.business_id
    JOIN value_chains vc ON vc.id = b.value_chain_id
    JOIN services s ON s.id = c.service_id
    JOIN case_statuses cs ON cs.code = c.status_code
    WHERE 1=1 ${dateFilterSql} ${serviceFilterSql}
  `).all(...params);

  const totalBusinesses = db.prepare('SELECT COUNT(*) AS cnt FROM businesses').get().cnt;
  const completed = cases.filter((c) => c.display_bucket === 'completed').length;
  const progress = cases.filter((c) => c.display_bucket === 'progress').length;
  const pending = cases.filter((c) => c.display_bucket === 'pending').length;

  const durations = cases
    .filter((c) => c.completed_at)
    .map((c) => Math.max(1, Math.round((new Date(c.completed_at) - new Date(c.created_at)) / 86400000)));
  const avgProcessing = durations.length
    ? Math.round((durations.reduce((a, b) => a + b, 0) / durations.length) * 10) / 10
    : 7;

  const totalHours = Math.round(cases.reduce((s, c) => s + Number(c.staff_hours || 0), 0) * 10) / 10;

  const feeRow = db.prepare(`
    SELECT COALESCE(SUM(
      CASE WHEN ft.txn_type = 'payment' THEN ft.amount
           WHEN ft.txn_type = 'reversal' THEN -ft.amount
           ELSE 0 END
    ), 0) AS total_collected
    FROM fee_transactions ft
    JOIN cases c ON c.id = ft.case_id
    JOIN services s ON s.id = c.service_id
    WHERE 1=1 ${dateFilterSql} ${serviceFilterSql}
  `).get(...params);

  const totalCollected = Number(feeRow.total_collected || 0);
  const costPerCase = cases.length ? Math.round((totalCollected / cases.length) * 100) / 100 : 0;

  // Value chain breakdown
  const vcCounts = {};
  for (const c of cases) {
    vcCounts[c.value_chain_name] = (vcCounts[c.value_chain_name] || 0) + 1;
  }
  const valueChains = Object.entries(vcCounts)
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count);

  // Monthly breakdown Jan..Dec
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const monthCounts = Array(12).fill(0);
  for (const c of cases) {
    const dt = new Date(c.created_at);
    if (!Number.isNaN(dt.getTime())) {
      monthCounts[dt.getMonth()] += 1;
    }
  }
  const monthlyPerformance = months.map((label, idx) => ({ month: label, count: monthCounts[idx] }));

  return {
    period,
    service,
    businesses: totalBusinesses,
    totalCases: cases.length,
    completed,
    progress,
    pending,
    processing: avgProcessing,
    totalStaffHours: totalHours,
    costPerCase,
    value: totalCollected,
    valueChains,
    monthlyPerformance
  };
}

// Director dashboard endpoint (powers director/dashboard.html)
router.get('/dashboard', requireAuth, requireRole('director', 'programme_manager'), (req, res) => {
  const db = getDb();
  const { period = 'year' } = req.query;
  const metrics = computeReportMetrics(db, { period, service: 'all' });

  const pendingApprovals = db.prepare("SELECT COUNT(*) AS cnt FROM cases WHERE approval_status = 'Pending'").get().cnt;
  const recentApprovals = db.prepare(`
    SELECT c.case_ref AS reference, b.business_name AS business, s.name AS service, c.approval_status AS status
    FROM cases c
    JOIN businesses b ON b.id = c.business_id
    JOIN services s ON s.id = c.service_id
    ORDER BY c.updated_at DESC
    LIMIT 6
  `).all();

  const trendSlice = period === 'six' ? metrics.monthlyPerformance.slice(6) : metrics.monthlyPerformance;

  return res.json({
    kpis: {
      totalBusinesses: metrics.businesses,
      activeCases: metrics.totalCases - metrics.completed,
      pendingApprovals,
      completedCases: metrics.completed
    },
    monthlyTrend: trendSlice,
    recentApprovals
  });
});

// Approvals list (powers director/approvals.html)
router.get('/approvals', requireAuth, requireRole('director', 'programme_manager', 'adviser'), (req, res) => {
  const db = getDb();
  const { search = '', status = 'All' } = req.query;

  const allApps = db.prepare(`
    SELECT c.id AS caseId, c.case_ref AS reference, b.business_name AS business,
           s.name AS service, substr(c.created_at, 1, 10) AS date,
           c.approval_status AS status, b.location, c.description
    FROM cases c
    JOIN businesses b ON b.id = c.business_id
    JOIN services s ON s.id = c.service_id
    ORDER BY CASE WHEN c.approval_status = 'Pending' THEN 0 ELSE 1 END, c.created_at DESC
  `).all();

  const summary = {
    total: allApps.length,
    pending: allApps.filter((a) => a.status === 'Pending').length,
    approved: allApps.filter((a) => a.status === 'Approved').length,
    rejected: allApps.filter((a) => a.status === 'Rejected').length
  };

  let filtered = allApps;
  if (search && String(search).trim()) {
    const q = String(search).trim().toLowerCase();
    filtered = filtered.filter((a) =>
      [a.reference, a.business, a.service].some((v) => String(v).toLowerCase().includes(q))
    );
  }
  if (status && status !== 'All') {
    filtered = filtered.filter((a) => a.status.toLowerCase() === String(status).toLowerCase());
  }

  return res.json({ summary, applications: filtered });
});

// Approve or Reject an application (powers #approveApplication & #rejectApplication on director/approvals.html)
router.post('/approvals/:caseRef/decision', requireAuth, requireRole('director', 'adviser'), (req, res) => {
  const { decision, comments = '' } = req.body || {};
  if (!['Approved', 'Rejected'].includes(decision)) {
    return res.status(400).json({ error: 'decision must be Approved or Rejected.' });
  }

  const db = getDb();
  const c = db.prepare(`
    SELECT c.*, b.owner_user_id, b.business_name, s.name AS service_name
    FROM cases c
    JOIN businesses b ON b.id = c.business_id
    JOIN services s ON s.id = c.service_id
    WHERE c.case_ref = ?
  `).get(req.params.caseRef);

  if (!c) {
    return res.status(404).json({ error: 'Application not found.' });
  }
  if (c.approval_status !== 'Pending') {
    return res.status(400).json({ error: `Application has already been ${c.approval_status.toLowerCase()}.` });
  }

  const nextCaseStatus = decision === 'Approved' ? 'APPROVED' : 'REJECTED';
  const now = new Date().toISOString();

  withTransaction(() => {
    db.prepare(`
      UPDATE cases
      SET approval_status = ?, status_code = ?, updated_at = datetime('now'),
          completed_at = COALESCE(completed_at, ?)
      WHERE id = ?
    `).run(decision, nextCaseStatus, now, c.id);

    db.prepare(`
      INSERT INTO case_status_history (case_id, old_status, new_status, changed_by, reason)
      VALUES (?, ?, ?, ?, ?)
    `).run(c.id, c.status_code, nextCaseStatus, req.user.id, comments || `Application ${decision} by ${req.user.fullName}`);

    logCaseActivity({
      caseId: c.id,
      userId: req.user.id,
      activityType: `APPLICATION_${decision.toUpperCase()}`,
      summary: `Application ${c.case_ref} marked as ${decision}`,
      details: comments || null
    });

    logAudit({
      userId: req.user.id,
      userRole: req.user.role,
      action: `APPROVAL_${decision.toUpperCase()}`,
      entityType: 'case',
      entityId: c.id,
      caseId: c.id,
      oldValues: { approval_status: c.approval_status, status_code: c.status_code },
      newValues: { approval_status: decision, status_code: nextCaseStatus, comments }
    });

    createNotification({
      userId: c.owner_user_id,
      caseId: c.id,
      title: `Application ${decision}: ${c.case_ref}`,
      message: `Your ${c.service_name} request for ${c.business_name} was ${decision.toLowerCase()}.`
    });
  });

  return res.json({
    application: {
      reference: c.case_ref,
      business: c.business_name,
      service: c.service_name,
      status: decision
    }
  });
});

// FR-10: Management Reports (powers director/reports.html & Programme Manager reporting)
router.get('/reports', requireAuth, requireRole('director', 'programme_manager'), (req, res) => {
  const db = getDb();
  const { period = 'year', service = 'all' } = req.query;
  const report = computeReportMetrics(db, { period, service });
  return res.json({ report });
});

// Export Management Report CSV (powers #exportReport on director/reports.html)
router.get('/reports/export.csv', requireAuth, requireRole('director', 'programme_manager'), (req, res) => {
  const db = getDb();
  const { period = 'year', service = 'all' } = req.query;
  const data = computeReportMetrics(db, { period, service });

  const rows = [
    ['Agricare ABSS Management Report'],
    ['Reporting Period', data.period],
    ['Service Filter', data.service],
    ['Total Businesses', data.businesses],
    ['Total Cases', data.totalCases],
    ['Cases Completed', data.completed],
    ['Cases In Progress', data.progress],
    ['Pending Cases', data.pending],
    ['Average Processing Days', data.processing],
    ['Total Staff Hours', data.totalStaffHours],
    ['Average Fee Per Case (GHS)', data.costPerCase],
    ['Total Fees Collected (GHS)', data.value]
  ];

  const csv = rows
    .map((row) => row.map((value) => `"${String(value).replaceAll('"', '""')}"`).join(','))
    .join('\r\n');

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="Agricare-Management-Report.csv"');
  return res.send(csv);
});

module.exports = router;
