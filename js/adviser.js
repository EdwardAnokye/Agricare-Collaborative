// ==========================================
// ADVISER CASE SEARCH AND FILTERS
// ==========================================

const searchInput = document.getElementById("searchInput");
const statusFilter = document.getElementById("statusFilter");
const serviceFilter = document.getElementById("serviceFilter");
const casesTable = document.getElementById("casesTable");

if (searchInput && casesTable) {
    searchInput.addEventListener("input", filterCases);
}

if (statusFilter && casesTable) {
    statusFilter.addEventListener("change", filterCases);
}

if (serviceFilter && casesTable) {
    serviceFilter.addEventListener("change", filterCases);
}

function filterCases() {
    const searchValue = searchInput.value.toLowerCase();
    const selectedStatus = statusFilter.value.toLowerCase();
    const selectedService = serviceFilter.value.toLowerCase();

    const rows = casesTable.querySelectorAll("tbody tr");

    rows.forEach(row => {
        const business = row.cells[0].textContent.toLowerCase();
        const entrepreneur = row.cells[1].textContent.toLowerCase();
        const service = row.cells[2].textContent.toLowerCase();
        const status = row.cells[4].textContent.toLowerCase();

        const matchesSearch =
            business.includes(searchValue) ||
            entrepreneur.includes(searchValue);

        const matchesStatus =
            selectedStatus === "all" ||
            status.includes(selectedStatus);

        const matchesService =
            selectedService === "all" ||
            service.includes(selectedService);

        row.style.display =
            matchesSearch && matchesStatus && matchesService
                ? ""
                : "none";
    });
}


// ==========================================
// APPOINTMENT SEARCH AND FILTER
// ==========================================

const appointmentSearch = document.getElementById("appointmentSearch");
const appointmentStatusFilter =
    document.getElementById("appointmentStatusFilter");

const appointmentsTable =
    document.getElementById("appointmentsTable");

if (appointmentSearch && appointmentsTable) {
    appointmentSearch.addEventListener(
        "input",
        filterAppointments
    );
}

if (appointmentStatusFilter && appointmentsTable) {
    appointmentStatusFilter.addEventListener(
        "change",
        filterAppointments
    );
}

function filterAppointments() {
    const searchValue = appointmentSearch.value.toLowerCase();
    const selectedStatus =
        appointmentStatusFilter.value.toLowerCase();

    const rows = appointmentsTable.querySelectorAll("tbody tr");

    rows.forEach(row => {
        const business = row.cells[0].textContent.toLowerCase();
        const status = row.cells[5].textContent.toLowerCase();

        const matchesSearch = business.includes(searchValue);

        const matchesStatus =
            selectedStatus === "all" ||
            status.includes(selectedStatus);

        row.style.display =
            matchesSearch && matchesStatus
                ? ""
                : "none";
    });
}


// ==========================================
// CANCEL APPOINTMENT
// ==========================================

function cancelAppointment(button) {
    const confirmation = confirm(
        "Are you sure you want to cancel this appointment?"
    );

    if (confirmation) {
        const row = button.closest("tr");

        row.cells[5].innerHTML =
            '<span class="status cancelled">Cancelled</span>';

        row.cells[6].innerHTML = "Cancelled";

        alert("Appointment cancelled successfully.");
    }
}


// ==========================================
// SCHEDULE APPOINTMENT
// ==========================================

const appointmentForm =
    document.getElementById("appointmentForm");

if (appointmentForm) {
    appointmentForm.addEventListener("submit", function(event) {
        event.preventDefault();

        const business =
            document.getElementById("businessName").value;

        const type =
            document.getElementById("appointmentType").value;

        const date =
            document.getElementById("appointmentDate").value;

        const time =
            document.getElementById("appointmentTime").value;

        const location =
            document.getElementById("appointmentLocation").value;

        const notes =
            document.getElementById("appointmentNotes").value;

        if (!business || !type || !date || !time || !location) {
            alert("Please complete all required fields.");
            return;
        }

        alert(
            "Appointment scheduled successfully!\n\n" +
            "Business: " + business +
            "\nType: " + type +
            "\nDate: " + date +
            "\nTime: " + time +
            "\nLocation: " + location
        );

        appointmentForm.reset();
    });
}


// ==========================================
// ADVISER NOTES
// ==========================================

const notesForm = document.getElementById("notesForm");

if (notesForm) {
    notesForm.addEventListener("submit", function(event) {
        event.preventDefault();

        const notes =
            document.getElementById("adviserNotes").value.trim();

        if (notes === "") {
            alert("Please enter notes before saving.");
            return;
        }

        alert("Adviser notes saved successfully!");
    });
}


// ==========================================
// CASE STATUS UPDATES
// ==========================================

function updateCaseStatus(status) {
    const confirmation = confirm(
        "Update this case status to: " + status + "?"
    );

    if (confirmation) {
        alert("Case status updated to: " + status);
    }
}