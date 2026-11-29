'use strict';

function escHtml(str) {
    return String(str ?? '').replace(/[&<>"']/g, (c) => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
    }[c]));
}

function statusClass(bucket) {
    if (bucket === 'completed' || bucket === 'approved') return 'completed';
    if (bucket === 'progress' || bucket === 'scheduled') return 'progress';
    if (bucket === 'rejected' || bucket === 'cancelled') return 'cancelled';
    return 'pending';
}

function formatDisplayDate(dateStr) {
    if (!dateStr) return '—';
    const d = new Date(dateStr.includes('T') ? dateStr : dateStr + 'T12:00:00');
    if (Number.isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

function formatDisplayTime(timeStr) {
    if (!timeStr) return '';
    const [hStr, mStr] = String(timeStr).split(':');
    const h = Number(hStr);
    if (Number.isNaN(h)) return timeStr;
    const ampm = h >= 12 ? 'PM' : 'AM';
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return `${h12}:${mStr || '00'} ${ampm}`;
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
    if (!res.ok) {
        throw new Error(data.error || 'Request failed');
    }
    return data;
}

// Determine active page by filename
const currentPath = location.pathname.toLowerCase();
const isDashboardPage = currentPath.endsWith('/dashboard.php');
const isCasesPage = currentPath.endsWith('/cases.php');
const isCaseDetailsPage = currentPath.endsWith('/case-details.php');
const isAppointmentsPage = currentPath.endsWith('/appointments.php');

// ==========================================
// 1. ADVISER DASHBOARD
// ==========================================
async function loadAdviserDashboard() {
    try {
        const data = await apiFetch('/api/cases/adviser-dashboard');
        const statNums = document.querySelectorAll('.stats-grid .stat-number');
        if (statNums.length >= 4) {
            statNums[0].textContent = data.stats.total;
            statNums[1].textContent = data.stats.pending;
            statNums[2].textContent = data.stats.inProgress;
            statNums[3].textContent = data.stats.completed;
        }

        const tbody = document.querySelector('.content-section table tbody');
        if (tbody) {
            tbody.innerHTML = data.recentCases.map((c) => `
                <tr>
                    <td>${escHtml(c.business_name)}</td>
                    <td>${escHtml(c.owner_name)}</td>
                    <td>${escHtml(c.service_name)}</td>
                    <td><span class="status ${statusClass(c.status_bucket)}">${escHtml(c.status_label)}</span></td>
                    <td><a href="case-details.php?id=${encodeURIComponent(c.case_ref)}">${c.status_bucket === 'pending' ? 'Review' : 'View'}</a></td>
                </tr>
            `).join('') || '<tr><td colspan="5">No assigned cases found.</td></tr>';
        }

        const apptList = document.querySelector('.appointment-list');
        if (apptList) {
            apptList.innerHTML = data.upcomingAppointments.map((a) => {
                const parts = formatDisplayDate(a.appointment_date).split(' ');
                const dayMonth = parts.length >= 2 ? `${parts[0]} ${parts[1]}` : a.appointment_date;
                return `
                    <div class="appointment-item">
                        <div>
                            <h3>${escHtml(a.business_name)}</h3>
                            <p>${escHtml(a.appointment_type)}</p>
                        </div>
                        <div class="appointment-date">
                            <strong>${escHtml(dayMonth)}</strong>
                            <span>${escHtml(formatDisplayTime(a.appointment_time))}</span>
                        </div>
                    </div>
                `;
            }).join('') || '<p>No upcoming appointments scheduled.</p>';
        }
    } catch (err) {
        console.error(err);
    }
}

// ==========================================
// 2. MY CASES (SEARCH & FILTERS)
// ==========================================
const searchInput = document.getElementById('searchInput');
const statusFilter = document.getElementById('statusFilter');
const serviceFilter = document.getElementById('serviceFilter');
const casesTable = document.getElementById('casesTable');

async function loadCasesList() {
    if (!casesTable) return;
    try {
        const params = new URLSearchParams({
            q: searchInput ? searchInput.value.trim() : '',
            status: statusFilter ? statusFilter.value : 'all',
            service: serviceFilter ? serviceFilter.value : 'all'
        });
        const data = await apiFetch('/api/cases?' + params.toString());

        const statNums = document.querySelectorAll('.stats-grid .stat-number');
        if (statNums.length >= 4 && (!searchInput?.value && statusFilter?.value === 'all' && serviceFilter?.value === 'all')) {
            statNums[0].textContent = data.summary.total;
            statNums[1].textContent = data.summary.pending;
            statNums[2].textContent = data.summary.inProgress;
            statNums[3].textContent = data.summary.completed;
        }

        const tbody = casesTable.querySelector('tbody');
        tbody.innerHTML = data.cases.map((c) => `
            <tr>
                <td>${escHtml(c.business_name)}</td>
                <td>${escHtml(c.owner_name)}</td>
                <td>${escHtml(c.service_name)}</td>
                <td>${escHtml(formatDisplayDate(c.created_at))}</td>
                <td><span class="status ${statusClass(c.status_bucket)}">${escHtml(c.status_label)}</span></td>
                <td><a href="case-details.php?id=${encodeURIComponent(c.case_ref)}">${c.status_bucket === 'pending' ? 'Review' : 'View'}</a></td>
            </tr>
        `).join('') || '<tr><td colspan="6">No matching cases found.</td></tr>';
    } catch (err) {
        console.error(err);
    }
}

if (isCasesPage && casesTable) {
    searchInput?.addEventListener('input', loadCasesList);
    statusFilter?.addEventListener('change', loadCasesList);
    serviceFilter?.addEventListener('change', loadCasesList);
    loadCasesList();
}

// ==========================================
// 3. CASE DETAILS, NOTES, DOCUMENTS & FR-11 ADVICE APPROVAL
// ==========================================
const activeCaseRef = new URLSearchParams(location.search).get('id') || 'ABSS-2026-001';
let loadedCase = null;

async function loadCaseDetails() {
    try {
        const data = await apiFetch('/api/cases/' + encodeURIComponent(activeCaseRef));
        loadedCase = data.case;

        const sections = document.querySelectorAll('.main-content .content-section');
        if (sections[0]) {
            const badge = sections[0].querySelector('.section-header .status');
            if (badge) {
                badge.className = 'status ' + statusClass(loadedCase.status_bucket);
                badge.textContent = loadedCase.status_label;
            }
            const vals = [
                loadedCase.business_name,
                loadedCase.owner_name,
                loadedCase.business_type,
                loadedCase.location,
                loadedCase.contact_number,
                loadedCase.business_email
            ];
            sections[0].querySelectorAll('.detail-item p').forEach((p, idx) => {
                if (vals[idx] !== undefined) p.textContent = vals[idx];
            });
        }

        if (sections[1]) {
            const caseVals = [
                loadedCase.case_ref,
                loadedCase.service_name,
                formatDisplayDate(loadedCase.created_at),
                loadedCase.assigned_adviser_name || 'Enterprise Adviser'
            ];
            sections[1].querySelectorAll('.detail-item p').forEach((p, idx) => {
                if (caseVals[idx] !== undefined) p.textContent = caseVals[idx];
            });
        }

        const docList = document.querySelector('.document-list');
        if (docList) {
            docList.innerHTML = data.documents.map((doc) => `
                <div class="document-item">
                    <div>
                        <h3>${escHtml(doc.document_type_name)}</h3>
                        <p>${escHtml(doc.file_name)} · ${escHtml(doc.review_status)}</p>
                    </div>
                    <a href="/api/documents/${doc.id}/file" target="_blank" class="btn-secondary">View Document</a>
                </div>
            `).join('') || '<p>No documents uploaded yet for this case.</p>';
        }

        const notesInput = document.getElementById('adviserNotes');
        if (notesInput && loadedCase.adviser_notes) {
            notesInput.value = loadedCase.adviser_notes;
        }

        renderAdviceApprovalSection(data);
    } catch (err) {
        console.error(err);
    }
}

function renderAdviceApprovalSection(data) {
    let adviceSection = document.getElementById('adviceApprovalSection');
    if (!adviceSection) {
        adviceSection = document.createElement('section');
        adviceSection.id = 'adviceApprovalSection';
        adviceSection.className = 'content-section';
        document.querySelector('.main-content')?.appendChild(adviceSection);
    }

    const adviceHtml = (data.adviceRecords || []).map((a) => `
        <div class="document-item" style="align-items:flex-start;">
            <div>
                <h3>Advice #${a.id} · <span class="status ${a.status === 'approved' ? 'completed' : (a.status === 'rejected' ? 'cancelled' : 'pending')}">${escHtml(a.status)}</span></h3>
                <p style="margin:6px 0; color:#17231D;">${escHtml(a.content)}</p>
                <p>Author: ${escHtml(a.author_name)}${a.approver_name ? ' · Approved by: ' + escHtml(a.approver_name) : ''}${a.released_at ? ' · Released: ' + escHtml(formatDisplayDate(a.released_at)) : ''}</p>
            </div>
            <div style="display:flex; gap:8px; flex-wrap:wrap;">
                ${a.status !== 'approved' && a.status !== 'rejected' ? `
                    <button type="button" class="btn-success" onclick="approveAdvice(${a.id}, 'approved')">Approve</button>
                    <button type="button" class="btn-secondary" onclick="approveAdvice(${a.id}, 'rejected')">Reject</button>
                ` : ''}
                ${a.status === 'approved' && !a.released_at ? `
                    <button type="button" class="btn-primary" onclick="releaseAdvice(${a.id})">Release to Entrepreneur</button>
                ` : ''}
            </div>
        </div>
    `).join('') || '<p style="margin-bottom:12px;">No advisory guidance drafted yet.</p>';

    adviceSection.innerHTML = `
        <div class="section-header">
            <h2>Advisory Guidance & Approval Gate (FR-11)</h2>
        </div>
        <div class="document-list" style="margin-bottom:16px;">${adviceHtml}</div>
        <form id="adviceDraftForm">
            <textarea id="adviceDraftInput" rows="3" placeholder="Draft official advisory guidance for approval before sending to entrepreneur..."></textarea>
            <button type="submit" class="btn-primary">Draft Advice for Approval</button>
        </form>
    `;

    document.getElementById('adviceDraftForm')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const content = document.getElementById('adviceDraftInput').value.trim();
        if (!content) {
            alert('Please enter advice content.');
            return;
        }
        try {
            await apiFetch(`/api/cases/${encodeURIComponent(activeCaseRef)}/advice`, {
                method: 'POST',
                body: JSON.stringify({ content })
            });
            await loadCaseDetails();
        } catch (err) {
            alert(err.message);
        }
    });
}

window.approveAdvice = async function (adviceId, decision) {
    let rejectionReason = '';
    if (decision === 'rejected') {
        rejectionReason = prompt('Enter reason for rejecting this advice:') || '';
        if (!rejectionReason.trim()) return;
    }
    try {
        await apiFetch(`/api/cases/${encodeURIComponent(activeCaseRef)}/advice/${adviceId}/approve`, {
            method: 'POST',
            body: JSON.stringify({ decision, rejectionReason })
        });
        await loadCaseDetails();
    } catch (err) {
        alert(err.message);
    }
};

window.releaseAdvice = async function (adviceId) {
    try {
        await apiFetch(`/api/cases/${encodeURIComponent(activeCaseRef)}/advice/${adviceId}/release`, {
            method: 'POST'
        });
        alert('Approved guidance released to entrepreneur.');
        await loadCaseDetails();
    } catch (err) {
        alert(err.message);
    }
};

const notesForm = document.getElementById('notesForm');
if (notesForm) {
    notesForm.addEventListener('submit', async function (event) {
        event.preventDefault();
        const notes = document.getElementById('adviserNotes').value.trim();
        if (!notes) {
            alert('Please enter notes before saving.');
            return;
        }
        try {
            await apiFetch(`/api/cases/${encodeURIComponent(activeCaseRef)}/notes`, {
                method: 'POST',
                body: JSON.stringify({ notes })
            });
            alert('Adviser notes saved successfully!');
        } catch (err) {
            alert(err.message);
        }
    });
}

window.updateCaseStatus = async function (status) {
    const confirmation = confirm('Update this case status to: ' + status + '?');
    if (!confirmation) return;
    try {
        await apiFetch(`/api/cases/${encodeURIComponent(activeCaseRef)}/status`, {
            method: 'PATCH',
            body: JSON.stringify({ status })
        });
        alert('Case status updated to: ' + status);
        await loadCaseDetails();
    } catch (err) {
        alert(err.message);
    }
};

// ==========================================
// 4. APPOINTMENTS (SCHEDULE, FILTER, CANCEL)
// ==========================================
const appointmentSearch = document.getElementById('appointmentSearch');
const appointmentStatusFilter = document.getElementById('appointmentStatusFilter');
const appointmentsTable = document.getElementById('appointmentsTable');
const appointmentForm = document.getElementById('appointmentForm');

async function loadBusinessesForDropdown() {
    const select = document.getElementById('businessName');
    if (!select) return;
    try {
        const data = await apiFetch('/api/businesses');
        select.innerHTML = '<option value="">Select business</option>' +
            data.businesses.map((b) => `<option value="${b.id}">${escHtml(b.business_name)}</option>`).join('');
    } catch (err) {
        console.error(err);
    }
}

async function loadAppointments() {
    if (!appointmentsTable) return;
    try {
        const params = new URLSearchParams({
            search: appointmentSearch ? appointmentSearch.value.trim() : '',
            status: appointmentStatusFilter ? appointmentStatusFilter.value : 'all'
        });
        const data = await apiFetch('/api/appointments?' + params.toString());

        const statNums = document.querySelectorAll('.stats-grid .stat-number');
        if (statNums.length >= 4) {
            statNums[0].textContent = data.stats.total;
            statNums[1].textContent = data.stats.upcoming;
            statNums[2].textContent = data.stats.completed;
            statNums[3].textContent = data.stats.cancelled;
        }

        const tbody = appointmentsTable.querySelector('tbody');
        tbody.innerHTML = data.appointments.map((a) => `
            <tr data-appt-id="${a.id}">
                <td>${escHtml(a.business_name)}</td>
                <td>${escHtml(a.appointment_type)}</td>
                <td>${escHtml(formatDisplayDate(a.appointment_date))}</td>
                <td>${escHtml(formatDisplayTime(a.appointment_time))}</td>
                <td>${escHtml(a.location)}</td>
                <td><span class="status ${statusClass(a.status)}">${escHtml(a.status.charAt(0).toUpperCase() + a.status.slice(1))}</span></td>
                <td>
                    ${a.status === 'scheduled'
                        ? `<button type="button" onclick="cancelAppointment(this, ${a.id})">Cancel</button>`
                        : (a.status === 'cancelled' ? 'Cancelled' : '—')}
                </td>
            </tr>
        `).join('') || '<tr><td colspan="7">No appointments found.</td></tr>';
    } catch (err) {
        console.error(err);
    }
}

window.cancelAppointment = async function (button, apptId) {
    const confirmation = confirm('Are you sure you want to cancel this appointment?');
    if (!confirmation) return;
    const id = apptId || button.closest('tr')?.dataset?.apptId;
    if (!id) return;
    try {
        await apiFetch(`/api/appointments/${id}/cancel`, { method: 'PATCH' });
        alert('Appointment cancelled successfully.');
        await loadAppointments();
    } catch (err) {
        alert(err.message);
    }
};

if (appointmentForm) {
    appointmentForm.addEventListener('submit', async function (event) {
        event.preventDefault();
        const businessVal = document.getElementById('businessName').value;
        const appointmentType = document.getElementById('appointmentType').value;
        const date = document.getElementById('appointmentDate').value;
        const time = document.getElementById('appointmentTime').value;
        const location = document.getElementById('appointmentLocation').value;
        const notes = document.getElementById('appointmentNotes').value;

        if (!businessVal || !appointmentType || !date || !time || !location) {
            alert('Please complete all required fields.');
            return;
        }

        const payload = /^\d+$/.test(businessVal)
            ? { businessId: Number(businessVal), appointmentType, date, time, location, notes }
            : { businessName: businessVal, appointmentType, date, time, location, notes };

        try {
            await apiFetch('/api/appointments', {
                method: 'POST',
                body: JSON.stringify(payload)
            });
            alert('Appointment scheduled successfully!');
            appointmentForm.reset();
            await loadAppointments();
        } catch (err) {
            alert(err.message);
        }
    });
}

if (isAppointmentsPage) {
    appointmentSearch?.addEventListener('input', loadAppointments);
    appointmentStatusFilter?.addEventListener('change', loadAppointments);
    loadBusinessesForDropdown();
    loadAppointments();
}

if (isDashboardPage) {
    loadAdviserDashboard();
}

if (isCaseDetailsPage) {
    loadCaseDetails();
}
