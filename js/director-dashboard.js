'use strict';

/* =========================================
   DIRECTOR DASHBOARD JAVASCRIPT (API-BACKED)
   ========================================= */

function escHtml(str) {
    return String(str ?? '').replace(/[&<>"']/g, (c) => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
}

async function directorFetch(url, options = {}) {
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

// Display today's date
const dateElement = document.getElementById('directorDate');
if (dateElement) {
    dateElement.textContent = new Date().toLocaleDateString('en-GB', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        year: 'numeric'
    });
}

// Dashboard search
const directorSearch = document.querySelector('.director-search input');
if (directorSearch) {
    directorSearch.addEventListener('input', function () {
        const searchValue = directorSearch.value.toLowerCase();
        const rows = document.querySelectorAll('.director-table tbody tr');
        rows.forEach(function (row) {
            row.style.display = row.textContent.toLowerCase().includes(searchValue) ? '' : 'none';
        });
    });
}

// Render SVG chart from backend monthly trend
function renderTrendSvg(monthlyTrend) {
    const svg = document.querySelector('.director-chart svg');
    if (!svg || !monthlyTrend || !monthlyTrend.length) return;

    const maxVal = Math.max(1, ...monthlyTrend.map((m) => m.count));
    const startX = 45;
    const endX = 540;
    const baseY = 235;
    const topY = 35;
    const stepX = monthlyTrend.length > 1 ? (endX - startX) / (monthlyTrend.length - 1) : 0;

    const points = monthlyTrend.map((m, idx) => {
        const x = Math.round(startX + idx * stepX);
        const y = Math.round(baseY - (m.count / maxVal) * (baseY - topY));
        return { x, y, month: m.month };
    });

    const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x} ${p.y}`).join(' ');
    const areaPath = `${linePath} L${points[points.length - 1].x} ${baseY} L${points[0].x} ${baseY} Z`;

    const paths = svg.querySelectorAll('path');
    if (paths[0]) paths[0].setAttribute('d', areaPath);
    if (paths[1]) paths[1].setAttribute('d', linePath);

    const monthsGroup = svg.querySelector('.chart-months');
    if (monthsGroup) {
        monthsGroup.innerHTML = points
            .map((p) => `<text x="${p.x}" y="258">${escHtml(p.month)}</text>`)
            .join('');
    }
}

async function loadDirectorDashboard() {
    const period = document.getElementById('chartPeriod')?.value || 'year';
    try {
        const data = await directorFetch('/api/director/dashboard?period=' + encodeURIComponent(period));

        const kpiCards = document.querySelectorAll('.director-stats .director-stat-card h2');
        if (kpiCards.length >= 4) {
            kpiCards[0].textContent = data.kpis.totalBusinesses;
            kpiCards[1].textContent = data.kpis.activeCases;
            kpiCards[2].textContent = data.kpis.pendingApprovals;
            kpiCards[3].textContent = data.kpis.completedCases;
        }

        renderTrendSvg(data.monthlyTrend);

        const tbody = document.querySelector('.director-table tbody');
        if (tbody) {
            tbody.innerHTML = data.recentApprovals.map((row) => `
                <tr>
                    <td>${escHtml(row.business)}</td>
                    <td>${escHtml(row.service)}</td>
                    <td><span class="director-status ${row.status.toLowerCase()}">${escHtml(row.status)}</span></td>
                </tr>
            `).join('') || '<tr><td colspan="3">No approvals recorded.</td></tr>';
        }
    } catch (err) {
        console.error(err);
    }
}

document.getElementById('chartPeriod')?.addEventListener('change', loadDirectorDashboard);

// Notifications button
const notifButton = document.querySelector('.director-icon-button[aria-label="Notifications"]');
if (notifButton) {
    notifButton.addEventListener('click', async function () {
        try {
            const data = await directorFetch('/api/notifications');
            const summary = (data.notifications || [])
                .slice(0, 5)
                .map((n) => `• ${n.title}: ${n.message}`)
                .join('\n');
            alert(summary || 'No new notifications.');
            if (data.unreadCount > 0) {
                await directorFetch('/api/notifications/read-all', { method: 'PATCH' });
            }
        } catch (err) {
            alert(err.message);
        }
    });
}

// Wire sidebar placeholder links cleanly to workspace views
document.querySelectorAll('.director-nav a[href="#"]').forEach((link) => {
    const text = link.textContent.trim().toLowerCase();
    if (text.includes('cases')) link.href = '/public/workspace.html#cases';
    else if (text.includes('users')) link.href = '/public/workspace.html#users';
    else if (text.includes('settings')) link.href = '/public/workspace.html#settings';
});

loadDirectorDashboard();
