
/* =========================================
   MANAGEMENT REPORTS FUNCTIONALITY
========================================= */

// Demonstration reporting data
const reportData = {
    year: {
        businesses: 120,
        completed: 76,
        progress: 24,
        pending: 20,
        processing: 7,
        value: 48750
    },
    six: {
        businesses: 85,
        completed: 48,
        progress: 22,
        pending: 15,
        processing: 6,
        value: 32500
    },
    three: {
        businesses: 42,
        completed: 25,
        progress: 10,
        pending: 7,
        processing: 5,
        value: 16400
    }
};

// Date
document.getElementById("reportDate").textContent =
    new Date().toLocaleDateString("en-GB", {
        weekday: "short",
        day: "numeric",
        month: "short",
        year: "numeric"
    });

// Update report cards and chart
function generateReport() {
    const period = document.getElementById("reportPeriod").value;
    const data = reportData[period];

    document.getElementById("reportBusinesses").textContent =
        data.businesses;

    document.getElementById("reportCompleted").textContent =
        data.completed;

    document.getElementById("reportProcessing").textContent =
        data.processing + " days";

    document.getElementById("reportValue").textContent =
        "GH₵ " + data.value.toLocaleString("en-GH");

    document.getElementById("donutTotal").textContent =
        data.businesses;

    document.getElementById("legendCompleted").textContent =
        data.completed;

    document.getElementById("legendProgress").textContent =
        data.progress;

    document.getElementById("legendPending").textContent =
        data.pending;

    const total = data.completed + data.progress + data.pending;

    const completedPercentage = data.completed / total * 100;
    const progressPercentage = data.progress / total * 100;

    document.getElementById("reportDonut").style.background =
        `conic-gradient(
            #16834c 0% ${completedPercentage}%,
            #f1ad24 ${completedPercentage}% ${completedPercentage + progressPercentage}%,
            #e77b32 ${completedPercentage + progressPercentage}% 100%
        )`;

    document.getElementById("reportService").value = "all";
}

// Generate report button
document.getElementById("generateReport")
    .addEventListener("click", generateReport);

// CSV export
document.getElementById("exportReport")
    .addEventListener("click", function () {
        const period = document.getElementById("reportPeriod").value;
        const data = reportData[period];

        const rows = [
            ["Agricare ABSS Management Report"],
            ["Reporting Period", period],
            ["Total Businesses", data.businesses],
            ["Cases Completed", data.completed],
            ["Cases In Progress", data.progress],
            ["Pending Cases", data.pending],
            ["Average Processing Days", data.processing],
            ["Programme Value (GHS)", data.value]
        ];

        const csv = rows.map(row =>
            row.map(value =>
                '"' + String(value).replace(/"/g, '""') + '"'
            ).join(",")
        ).join("\r\n");

        const blob = new Blob([csv], {
            type: "text/csv;charset=utf-8;"
        });

        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");

        link.href = url;
        link.download = "Agricare-Management-Report.csv";

        link.click();

        URL.revokeObjectURL(url);
    });

// Initial report
generateReport();
