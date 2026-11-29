'use strict';

/* =========================================
   MANAGEMENT REPORTS FUNCTIONALITY (API-BACKED)
   ========================================= */

function escHtml(str) {
    return String(str ?? '').replace(/[&<>"']/g, (c) => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
}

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

document.getElementById('reportDate').textContent =
    new Date().toLocaleDateString('en-GB', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        year: 'numeric'
    });

async function generateReport() {
    const period = document.getElementById('reportPeriod').value;
    const service = document.getElementById('reportService').value;

    try {
        const params = new URLSearchParams({ period, service });
        const { report: data } = await apiFetch('/api/reports?' + params.toString());

        document.getElementById('reportBusinesses').textContent = data.businesses;
        document.getElementById('reportCompleted').textContent = data.completed;
        document.getElementById('reportProcessing').textContent = data.processing + ' days';
        document.getElementById('reportValue').textContent = 'GH₵ ' + Number(data.value).toLocaleString('en-GH');

        const total = Math.max(1, data.completed + data.progress + data.pending);
        document.getElementById('donutTotal').textContent = data.totalCases;
        document.getElementById('legendCompleted').textContent = data.completed;
        document.getElementById('legendProgress').textContent = data.progress;
        document.getElementById('legendPending').textContent = data.pending;

        const completedPct = (data.completed / total) * 100;
        const progressPct = (data.progress / total) * 100;

        document.getElementById('reportDonut').style.background = `conic-gradient(
            #16834c 0% ${completedPct}%,
            #f1ad24 ${completedPct}% ${completedPct + progressPct}%,
            #e77b32 ${completedPct + progressPct}% 100%
        )`;

        const barsContainer = document.getElementById('reportBars');
        if (barsContainer && data.valueChains) {
            const maxVc = Math.max(1, ...data.valueChains.map((v) => v.count));
            barsContainer.innerHTML = data.valueChains.map((vc) => {
                const widthPct = Math.round((vc.count / maxVc) * 100);
                return `
                    <div class="report-bar-row">
                        <span>${escHtml(vc.name)}</span>
                        <div class="report-bar-track"><div style="width:${widthPct}%"></div></div>
                        <strong>${vc.count}</strong>
                    </div>
                `;
            }).join('') || '<p>No value chain data in period.</p>';
        }

        const monthlyChart = document.getElementById('monthlyChart');
        if (monthlyChart && data.monthlyPerformance) {
            const maxMonth = Math.max(1, ...data.monthlyPerformance.map((m) => m.count));
            monthlyChart.innerHTML = data.monthlyPerformance.map((m) => {
                const heightPct = m.count === 0 ? 8 : Math.max(15, Math.round((m.count / maxMonth) * 95));
                return `
                    <div class="report-month-column" title="${m.month}: ${m.count} cases">
                        <div style="height:${heightPct}%"></div>
                        <span>${escHtml(m.month)}</span>
                    </div>
                `;
            }).join('');
        }
    } catch (err) {
        console.error(err);
    }
}

document.getElementById('generateReport').addEventListener('click', generateReport);

document.getElementById('exportReport').addEventListener('click', function () {
    const period = document.getElementById('reportPeriod').value;
    const service = document.getElementById('reportService').value;
    const params = new URLSearchParams({ period, service });
    location.href = '/api/reports/export.csv?' + params.toString();
});

const reportSearch = document.querySelector('.director-search input');
if (reportSearch) {
    reportSearch.addEventListener('input', function () {
        const q = reportSearch.value.trim().toLowerCase();
        document.querySelectorAll('#reportBars .report-bar-row').forEach((row) => {
            row.style.display = row.textContent.toLowerCase().includes(q) ? '' : 'none';
        });
    });
}

document.querySelectorAll('.director-nav a[href="#"]').forEach((link) => {
    const text = link.textContent.trim().toLowerCase();
    if (text.includes('cases')) link.href = '/public/workspace.html#cases';
    else if (text.includes('users')) link.href = '/public/workspace.html#users';
    else if (text.includes('settings')) link.href = '/public/workspace.html#settings';
});

generateReport();
