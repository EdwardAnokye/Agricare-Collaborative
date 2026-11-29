'use strict';

/* =========================================
   DIRECTOR APPROVALS FUNCTIONALITY (API-BACKED)
   ========================================= */

let applications = [];
let selectedApplication = null;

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

const dateElement = document.getElementById('approvalDate');
if (dateElement) {
    dateElement.textContent = new Date().toLocaleDateString('en-GB', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        year: 'numeric'
    });
}

function updateApprovalSummary(summary) {
    const s = summary || {
        total: applications.length,
        pending: applications.filter((a) => a.status === 'Pending').length,
        approved: applications.filter((a) => a.status === 'Approved').length,
        rejected: applications.filter((a) => a.status === 'Rejected').length
    };
    document.getElementById('totalApplications').textContent = s.total;
    document.getElementById('pendingApplications').textContent = s.pending;
    document.getElementById('approvedApplications').textContent = s.approved;
    document.getElementById('rejectedApplications').textContent = s.rejected;
}

async function loadAndRenderApplications() {
    const tbody = document.getElementById('approvalTableBody');
    const search = document.getElementById('approvalSearch').value.trim();
    const filter = document.getElementById('approvalFilter').value;

    try {
        const params = new URLSearchParams({ search, status: filter });
        const data = await apiFetch('/api/approvals?' + params.toString());
        applications = data.applications || [];
        updateApprovalSummary(data.summary);

        tbody.innerHTML = '';
        document.getElementById('approvalEmpty').hidden = applications.length !== 0;

        applications.forEach(function (application) {
            const row = document.createElement('tr');
            const values = [
                application.reference,
                application.business,
                application.service,
                new Date(application.date + 'T12:00:00').toLocaleDateString('en-GB')
            ];

            values.forEach(function (value) {
                const cell = document.createElement('td');
                cell.textContent = value;
                row.appendChild(cell);
            });

            const statusCell = document.createElement('td');
            const status = document.createElement('span');
            status.className = 'approval-status ' + application.status.toLowerCase();
            status.textContent = application.status;
            statusCell.appendChild(status);
            row.appendChild(statusCell);

            const actionCell = document.createElement('td');
            const action = document.createElement('div');
            action.className = 'approval-action';

            const reviewButton = document.createElement('button');
            reviewButton.type = 'button';
            reviewButton.className = 'approval-review';
            reviewButton.textContent = 'Review';
            reviewButton.addEventListener('click', function () {
                openApplication(application.reference);
            });

            action.appendChild(reviewButton);
            actionCell.appendChild(action);
            row.appendChild(actionCell);

            tbody.appendChild(row);
        });
    } catch (err) {
        console.error(err);
    }
}

function openApplication(reference) {
    selectedApplication = applications.find((a) => a.reference === reference);
    if (!selectedApplication) return;

    const a = selectedApplication;
    const details = document.getElementById('approvalDetails');
    details.replaceChildren();

    const grid = document.createElement('div');
    grid.className = 'approval-detail-grid';

    const fields = [
        ['Reference Number', a.reference],
        ['Business Name', a.business],
        ['Service Requested', a.service],
        ['Submission Date', new Date(a.date + 'T12:00:00').toLocaleDateString('en-GB')],
        ['Business Location', a.location],
        ['Current Status', a.status]
    ];

    fields.forEach(function ([label, value]) {
        const item = document.createElement('div');
        item.className = 'approval-detail-item';
        const small = document.createElement('small');
        small.textContent = label;
        const strong = document.createElement('strong');
        strong.textContent = value;
        item.append(small, strong);
        grid.appendChild(item);
    });

    const description = document.createElement('div');
    description.className = 'approval-description';
    const heading = document.createElement('h3');
    heading.textContent = 'Request Description';
    const paragraph = document.createElement('p');
    paragraph.textContent = a.description || 'No description provided.';
    description.append(heading, paragraph);

    details.append(grid, description);
    document.getElementById('approvalFeedback').textContent = '';

    const isPending = a.status === 'Pending';
    document.getElementById('approveApplication').hidden = !isPending;
    document.getElementById('rejectApplication').hidden = !isPending;
    document.getElementById('approvalModal').hidden = false;
}

async function updateApplicationStatus(decision) {
    if (!selectedApplication || selectedApplication.status !== 'Pending') return;

    const confirmed = confirm('Are you sure you want to ' + decision.toLowerCase() + ' this application?');
    if (!confirmed) return;

    const feedback = document.getElementById('approvalFeedback');
    feedback.textContent = 'Saving decision...';

    try {
        await apiFetch(`/api/approvals/${encodeURIComponent(selectedApplication.reference)}/decision`, {
            method: 'POST',
            body: JSON.stringify({ decision })
        });
        selectedApplication.status = decision;
        feedback.textContent = 'Application successfully marked as ' + decision + '.';
        document.getElementById('approveApplication').hidden = true;
        document.getElementById('rejectApplication').hidden = true;
        await loadAndRenderApplications();
    } catch (err) {
        feedback.textContent = err.message;
    }
}

document.getElementById('approvalSearch').addEventListener('input', loadAndRenderApplications);
document.getElementById('approvalFilter').addEventListener('change', loadAndRenderApplications);
document.getElementById('approveApplication').addEventListener('click', () => updateApplicationStatus('Approved'));
document.getElementById('rejectApplication').addEventListener('click', () => updateApplicationStatus('Rejected'));

document.getElementById('closeApprovalModal').addEventListener('click', function () {
    document.getElementById('approvalModal').hidden = true;
});

document.getElementById('approvalModal').addEventListener('click', function (event) {
    if (event.target.id === 'approvalModal') {
        event.currentTarget.hidden = true;
    }
});

document.querySelectorAll('.director-nav a[href="#"]').forEach((link) => {
    const text = link.textContent.trim().toLowerCase();
    if (text.includes('cases')) link.href = '/public/workspace.html#cases';
    else if (text.includes('users')) link.href = '/public/workspace.html#users';
    else if (text.includes('settings')) link.href = '/public/workspace.html#settings';
});

loadAndRenderApplications();
