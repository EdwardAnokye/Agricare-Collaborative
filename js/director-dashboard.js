
/* =========================================
   DIRECTOR DASHBOARD JAVASCRIPT
========================================= */

// Display today's date
const dateElement = document.getElementById("directorDate");

if (dateElement) {
    dateElement.textContent = new Date().toLocaleDateString("en-GB", {
        weekday: "short",
        day: "numeric",
        month: "short",
        year: "numeric"
    });
}

// Dashboard search
const directorSearch = document.querySelector(".director-search input");

if (directorSearch) {
    directorSearch.addEventListener("input", function () {
        const searchValue = directorSearch.value.toLowerCase();

        const rows = document.querySelectorAll(
            ".director-table tbody tr"
        );

        rows.forEach(function (row) {
            row.style.display = row.textContent
                .toLowerCase()
                .includes(searchValue) ? "" : "none";
        });
    });
}
