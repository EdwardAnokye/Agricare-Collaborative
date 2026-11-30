<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Case Details | Agricare</title>

    <link rel="stylesheet" href="../../css/style.css">
</head>

<body>

    <!-- Sidebar -->
    <aside class="sidebar">
        <div class="logo">
            <h2>Agricare</h2>
            <p>Business Support System</p>
        </div>

        <nav>
            <a href="dashboard.php">Dashboard</a>
            <a href="cases.php" class="active">My Cases</a>
            <a href="appointments.php">Appointments</a>
        </nav>

        <div class="sidebar-bottom">
            <a href="../../index.php">Logout</a>
        </div>
    </aside>


    <!-- Main Content -->
    <main class="main-content">

        <!-- Header -->
        <header class="topbar">
            <div>
                <h1>Case Details</h1>
                <p>Review and manage business support applications.</p>
            </div>

            <div class="profile">
                <span>Enterprise Adviser</span>
                <div class="avatar">EA</div>
            </div>
        </header>


        <!-- Back Button -->
        <div class="page-actions">
            <a href="cases.php">← Back to My Cases</a>
        </div>


        <!-- Business Information -->
        <section class="content-section">

            <div class="section-header">
                <h2>Business Information</h2>
                <span class="status pending">Pending Review</span>
            </div>

            <div class="details-grid">

                <div class="detail-item">
                    <label>Business Name</label>
                    <p>GreenHarvest Farms</p>
                </div>

                <div class="detail-item">
                    <label>Business Owner</label>
                    <p>Kwame Mensah</p>
                </div>

                <div class="detail-item">
                    <label>Business Type</label>
                    <p>Agricultural Enterprise</p>
                </div>

                <div class="detail-item">
                    <label>Location</label>
                    <p>Eastern Region, Ghana</p>
                </div>

                <div class="detail-item">
                    <label>Contact Number</label>
                    <p>024 XXX XXXX</p>
                </div>

                <div class="detail-item">
                    <label>Email Address</label>
                    <p>kwame@example.com</p>
                </div>

            </div>

        </section>


        <!-- Case Information -->
        <section class="content-section">

            <h2>Case Information</h2>

            <div class="details-grid">

                <div class="detail-item">
                    <label>Case ID</label>
                    <p>ABSS-2026-001</p>
                </div>

                <div class="detail-item">
                    <label>Service Requested</label>
                    <p>Business Registration</p>
                </div>

                <div class="detail-item">
                    <label>Date Submitted</label>
                    <p>20 November 2026</p>
                </div>

                <div class="detail-item">
                    <label>Assigned Adviser</label>
                    <p>Enterprise Adviser</p>
                </div>

            </div>

        </section>


        <!-- Documents -->
        <section class="content-section">

            <div class="section-header">
                <h2>Submitted Documents</h2>
            </div>

            <div class="document-list">

                <div class="document-item">
                    <div>
                        <h3>Business Registration Form</h3>
                        <p>PDF Document</p>
                    </div>

                    <a href="#" class="btn-secondary">View Document</a>
                </div>

                <div class="document-item">
                    <div>
                        <h3>National ID</h3>
                        <p>PDF Document</p>
                    </div>

                    <a href="#" class="btn-secondary">View Document</a>
                </div>

                <div class="document-item">
                    <div>
                        <h3>Business Plan</h3>
                        <p>PDF Document</p>
                    </div>

                    <a href="#" class="btn-secondary">View Document</a>
                </div>

            </div>

        </section>


        <!-- Adviser Notes -->
        <section class="content-section">

            <h2>Adviser Notes</h2>

            <form id="notesForm">

                <textarea
                    id="adviserNotes"
                    rows="5"
                    placeholder="Enter your review notes, recommendations, or observations..."
                ></textarea>

                <button type="submit" class="btn-primary">
                    Save Notes
                </button>

            </form>

        </section>


        <!-- Case Actions -->
        <section class="content-section">

            <h2>Review Actions</h2>

            <div class="review-actions">

                <button class="btn-primary" onclick="updateCaseStatus('In Progress')">
                    Start Review
                </button>

                <button class="btn-secondary" onclick="updateCaseStatus('Pending Documents')">
                    Request Additional Documents
                </button>

                <button class="btn-success" onclick="updateCaseStatus('Completed')">
                    Mark as Completed
                </button>

            </div>

        </section>

    </main>

    <script src="../../js/adviser.js"></script>
    <script src="/js/vibrant-ui.js"></script>

</body>
</html>