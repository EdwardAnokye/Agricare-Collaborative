'use strict';

let rows = [];
const page = document.body.dataset.page;
const $ = (id) => document.getElementById(id);
const money = (n) => 'GHC ' + Number(n || 0).toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const total = (r) => Number(r.charge || 0) + Number(r.processing || 0);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const paid = () => rows.filter((r) => r.status === 'Paid');
const pending = () => rows.filter((r) => r.status === 'Pending');
const sum = (a) => a.reduce((s, r) => s + total(r), 0);
const param = new URLSearchParams(location.search).get('id');

$('nav').innerHTML = [
  ['index', '⌂', 'Dashboard'],
  ['fees', '▤', 'Fee Management'],
  ['payments', '▣', 'Payments'],
  ['receipts', '▧', 'Receipts'],
  ['index', '▥', 'Reports']
].map(([p, i, n]) => `<a href="${p}.html${n === 'Reports' ? '#reports' : ''}" class="${p === page && n !== 'Reports' ? 'active' : ''}">${i} &nbsp; ${n}</a>`).join('')
  + `<a href="/index.php" style="margin-top:16px; opacity:.85;">↩ &nbsp; Switch User / Logout</a>`;

async function apiFetch(url, options = {}) {
  const res = await fetch(url, {
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options
  });
  if (res.status === 401) {
    location.href = '/?next=' + encodeURIComponent(location.pathname + location.search);
    throw new Error('Authentication required');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
}

const heading = (a, b) => `<h1>${a}</h1><p>${b}</p>`;
const cards = () => `<div class="cards">${[
  ['▣', 'Total fees collected', money(sum(paid()))],
  ['◷', 'Pending payments', money(sum(pending()))],
  ['▧', 'Issued receipts', paid().length],
  ['!', 'Outstanding', pending().length]
].map(([i, l, v]) => `<div class="card"><span class="icon">${i}</span><div><small>${l}</small><strong>${v}</strong></div></div>`).join('')}</div>`;

function table(list, fees = false) {
  return `<div class="scroll"><table><thead><tr>${(fees
    ? ['Request ID', 'Business Name', 'Service', 'Amount (GHC)', 'Status', 'Action']
    : ['Receipt No.', 'Request ID', 'Business', 'Amount', 'Date', 'Action']
  ).map((x) => `<th>${x}</th>`).join('')}</tr></thead><tbody>${list.map((r) => `<tr>${(fees
    ? [r.id, r.business, r.service, money(total(r)), `<span class="badge ${r.status === 'Pending' ? 'pending' : ''}">${r.status}</span>`]
    : [r.receipt, r.id, r.business, money(total(r)), r.date]
  ).map((x, i) => `<td>${fees && i === 4 ? x : esc(x)}</td>`).join('')}<td><a class="btn" href="${r.status === 'Paid' ? 'receipts' : 'payments'}.html?id=${encodeURIComponent(r.id)}">${r.status === 'Paid' ? 'View' : 'Process'}</a></td></tr>`).join('') || '<tr><td colspan="6">No matching records.</td></tr>'}</tbody></table></div>`;
}

function filter() {
  const q = ($('globalSearch').value + ' ' + ($('search')?.value || '')).trim().toLowerCase().split(/\s+/).filter(Boolean);
  const status = $('status')?.value || 'All';
  const list = (page === 'fees' ? rows : paid()).filter((r) =>
    q.every((w) => Object.values(r).join(' ').toLowerCase().includes(w)) &&
    (status === 'All' || r.status === status)
  );
  $('records').innerHTML = table(list, page === 'fees');
}

function exportCsv() {
  location.href = '/api/finance/export.csv';
}

async function initFinance() {
  try {
    const data = await apiFetch('/api/finance/fees');
    rows = data.records || [];
  } catch (err) {
    $('content').innerHTML = `<section class="panel"><p>${esc(err.message)}</p></section>`;
    return;
  }

  if (page === 'index' || page === 'fees') {
    $('content').innerHTML =
      heading(
        page === 'index' ? 'Finance Dashboard' : 'Fee & Payment Management',
        page === 'index' ? 'Manage fees, payments and receipts.' : 'Track fees, process payments and issue receipts.'
      ) +
      cards() +
      `<section class="panel" id="reports"><h2>${page === 'index' ? 'Recent Payments' : 'Fee Management'}</h2><div class="toolbar"><input id="search" placeholder="Search by business name or ID" aria-label="Search records">${page === 'fees' ? '<select id="status" aria-label="Payment status"><option>All</option><option>Paid</option><option>Pending</option></select>' : ''}<button class="right" id="export">Export CSV</button></div><div id="records"></div></section>`;
    filter();
    ['globalSearch', 'search', 'status'].forEach((id) => $(id)?.addEventListener('input', filter));
    $('status')?.addEventListener('change', filter);
    $('export').onclick = exportCsv;
  }

  if (page === 'payments') {
    $('globalSearch').disabled = true;
    $('content').innerHTML =
      heading('Payment Processing', 'Record an approved fee payment and issue an official receipt.') +
      `<section class="panel form"><h2>Process Payment</h2><form id="paymentForm"><label for="request">Support request</label><select id="request" required>${pending().map((r) => `<option value="${esc(r.id)}">${esc(r.id)} – ${esc(r.business)}</option>`).join('')}</select><div id="breakdown"></div><label for="method">Payment Method</label><select id="method" required><option>Mobile Money</option><option>Cash</option><option>Bank Transfer</option></select><p class="notice">Transactions are append-only and audited under NFR-07.</p><button id="confirm">Confirm Payment</button></form><p id="message" role="status"></p></section>`;

    if (pending().some((r) => r.id === param)) $('request').value = param;

    function detail() {
      const r = pending().find((x) => x.id === $('request').value);
      $('confirm').disabled = !r;
      $('breakdown').innerHTML = r
        ? `<div class="line"><span>Business</span><b>${esc(r.business)}</b></div><div class="line"><span>Service</span><b>${esc(r.service)}</b></div><h2 style="margin-top:24px">Approved Fees</h2><div class="line"><span>Agricare Service Charge</span><span>${money(r.charge)}</span></div><div class="line"><span>Official Agency / Processing Fee</span><span>${money(r.processing)}</span></div><div class="line total"><span>Total</span><span>${money(total(r))}</span></div>`
        : '<p>No pending payments.</p>';
    }

    detail();
    $('request').onchange = detail;
    $('paymentForm').onsubmit = async (e) => {
      e.preventDefault();
      $('confirm').disabled = true;
      $('message').textContent = 'Recording payment...';
      try {
        const res = await apiFetch('/api/finance/payments', {
          method: 'POST',
          body: JSON.stringify({
            caseRef: $('request').value,
            method: $('method').value
          })
        });
        location.href = 'receipts.html?id=' + encodeURIComponent(res.payment.caseRef);
      } catch (err) {
        $('message').textContent = err.message;
        $('confirm').disabled = false;
      }
    };
  }

  if (page === 'receipts') {
    $('globalSearch').disabled = true;
    $('content').innerHTML =
      heading('Receipts', 'View and print official payment receipts.') +
      `<div class="toolbar no-print"><select id="receiptSelect" aria-label="Select receipt">${paid().map((r) => `<option value="${esc(r.id)}">${esc(r.receipt)} – ${esc(r.business)}</option>`).join('')}</select></div><section class="panel receipt" id="receipt"></section>`;

    if (paid().some((r) => r.id === param)) $('receiptSelect').value = param;

    function render() {
      const r = paid().find((x) => x.id === $('receiptSelect').value);
      $('receipt').innerHTML = r
        ? `<div class="success" style="font-size:32px">✓</div><h2>AgriCare Business Support System</h2><p>Official Payment Receipt</p>${[
            ['Receipt No.', r.receipt],
            ['Request ID', r.id],
            ['Business', r.business],
            ['Service', r.service],
            ['Amount Paid', money(total(r))],
            ['Payment Method', r.method],
            ['Date', r.date]
          ].map(([k, v]) => `<div class="line"><span>${k}</span><b>${esc(v)}</b></div>`).join('')}<div class="success">✓ Payment Recorded &amp; Verified</div><button class="no-print" id="print">Print / Save PDF</button>`
        : 'No receipts available.';
      $('print')?.addEventListener('click', () => window.print());
    }

    render();
    $('receiptSelect').onchange = render;
  }
}

initFinance();
