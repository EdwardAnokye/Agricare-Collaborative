
/* =========================================
   DIRECTOR APPROVALS FUNCTIONALITY
========================================= */

// Demonstration applications.
// Replace with database records when backend is connected.

let applications = [
    {
        reference: "REQ-001",
        business: "GreenHarvest Farms",
        service: "Business Registration",
        date: "2026-11-14",
        status: "Pending",
        location: "Accra",
        description: "Application for registration of an agribusiness."
    },
    {
        reference: "REQ-002",
        business: "AgriGrowth Ltd",
        service: "Project Certification",
        date: "2026-11-15",
        status: "Pending",
        location: "Kumasi",
        description: "Request for certification of an agricultural project."
    },
    {
        reference: "REQ-003",
        business: "Fresh Roots",
        service: "Business Registration",
        date: "2026-11-16",
        status: "Approved",
        location: "Cape Coast",
        description: "Registration of a fresh produce business."
    },
    {
        reference: "REQ-004",
        business: "Sunrise Crops",
        service: "Business Advisory",
        date: "2026-11-17",
        status: "Rejected",
        location: "Tamale",
        description: "Request for agricultural business advisory support."
    },
    {
        reference: "REQ-005",
        business: "Kente Farms",
        service: "Project Certification",
        date: "2026-11-18",
        status: "Pending",
        location: "Eastern Region",
        description: "Request for project verification and certification."
    }
];

let selectedApplication = null;

// Date display
const dateElement = document.getElementById("approvalDate");

if (dateElement) {
    dateElement.textContent = new Date().toLocaleDateString("en-GB", {
        weekday: "short",
        day: "numeric",
        month: "short",
        year: "numeric"
    });
}

// Update summary cards
function updateApprovalSummary() {
    document.getElementById("totalApplications").textContent =
        applications.length;

    document.getElementById("pendingApplications").textContent =
        applications.filter(a => a.status === "Pending").length;

    document.getElementById("approvedApplications").textContent =
        applications.filter(a => a.status === "Approved").length;

    document.getElementById("rejectedApplications").textContent =
        applications.filter(a => a.status === "Rejected").length;
}

// Render applications
function renderApplications() {
    const tbody = document.getElementById("approvalTableBody");
    const search = document.getElementById("approvalSearch").value.toLowerCase();
    const filter = document.getElementById("approvalFilter").value;

    tbody.innerHTML = "";

    const filtered = applications.filter(function (application) {
        const matchesSearch = [
            application.reference,
            application.business,
            application.service
        ].some(value => value.toLowerCase().includes(search));

        const matchesFilter =
            filter === "All" || application.status === filter;

        return matchesSearch && matchesFilter;
    });

    document.getElementById("approvalEmpty").hidden = filtered.length !== 0;

    filtered.forEach(function (application) {
        const row = document.createElement("tr");

        const values = [
            application.reference,
            application.business,
            application.service,
            new Date(application.date + "T12:00:00").toLocaleDateString("en-GB")
        ];

        values.forEach(function (value) {
            const cell = document.createElement("td");
            cell.textContent = value;
            row.appendChild(cell);
        });

        const statusCell = document.createElement("td");
        const status = document.createElement("span");

        status.className = "approval-status " +
            application.status.toLowerCase();

        status.textContent = application.status;
        statusCell.appendChild(status);
        row.appendChild(statusCell);

        const actionCell = document.createElement("td");
        const action = document.createElement("div");
        action.className = "approval-action";

        const reviewButton = document.createElement("button");
        reviewButton.type = "button";
        reviewButton.className = "approval-review";
        reviewButton.textContent = "Review";

        reviewButton.addEventListener("click", function () {
            openApplication(application.reference);
        });

        action.appendChild(reviewButton);
        actionCell.appendChild(action);
        row.appendChild(actionCell);

        tbody.appendChild(row);
    });

    updateApprovalSummary();
}

// Open application details
function openApplication(reference) {
    selectedApplication = applications.find(
        a => a.reference === reference
    );

    if (!selectedApplication) return;

    const a = selectedApplication;
    const details = document.getElementById("approvalDetails");

    details.replaceChildren();

    const grid = document.createElement("div");
    grid.className = "approval-detail-grid";

    const fields = [
        ["Reference Number", a.reference],
        ["Business Name", a.business],
        ["Service Requested", a.service],
        ["Submission Date", new Date(a.date + "T12:00:00").toLocaleDateString("en-GB")],
        ["Business Location", a.location],
        ["Current Status", a.status]
    ];

    fields.forEach(function ([label, value]) {
        const item = document.createElement("div");
        item.className = "approval-detail-item";

        const small = document.createElement("small");
        small.textContent = label;

        const strong = document.createElement("strong");
        strong.textContent = value;

        item.append(small, strong);
        grid.appendChild(item);
    });

    const description = document.createElement("div");
    description.className = "approval-description";

    const heading = document.createElement("h3");
    heading.textContent = "Request Description";

    const paragraph = document.createElement("p");
    paragraph.textContent = a.description;

    description.append(heading, paragraph);
    details.append(grid, description);

    document.getElementById("approvalFeedback").textContent = "";

    const isPending = a.status === "Pending";

    document.getElementById("approveApplication").hidden = !isPending;
    document.getElementById("rejectApplication").hidden = !isPending;

    document.getElementById("approvalModal").hidden = false;
}

// Make an approval decision
function updateApplicationStatus(status) {
    if (!selectedApplication || selectedApplication.status !== "Pending") {
        return;
    }

    const confirmed = confirm(
        "Are you sure you want to " + status.toLowerCase() +
        " this application?"
    );

    if (!confirmed) return;

    selectedApplication.status = status;

    document.getElementById("approvalFeedback").textContent =
        "Application successfully marked as " + status + ".";

    renderApplications();

    document.getElementById("approveApplication").hidden = true;
    document.getElementById("rejectApplication").hidden = true;
}

// Event listeners
document.getElementById("approvalSearch")
    .addEventListener("input", renderApplications);

document.getElementById("approvalFilter")
    .addEventListener("change", renderApplications);

document.getElementById("approveApplication")
    .addEventListener("click", function () {
        updateApplicationStatus("Approved");
    });

document.getElementById("rejectApplication")
    .addEventListener("click", function () {
        updateApplicationStatus("Rejected");
    });

document.getElementById("closeApprovalModal")
    .addEventListener("click", function () {
        document.getElementById("approvalModal").hidden = true;
    });

document.getElementById("approvalModal")
    .addEventListener("click", function (event) {
        if (event.target.id === "approvalModal") {
            event.currentTarget.hidden = true;
        }
    });

// Initial display
renderApplications();
