<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Adviser Dashboard | Agricare</title>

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
            <a href="dashboard.php" class="active">Dashboard</a>
            <a href="cases.php">My Cases</a>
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
                <h1>Adviser Dashboard</h1>
                <p>Welcome back! Here's an overview of your assigned cases.</p>
            </div>

            <div class="profile">
                <span>Enterprise Adviser</span>
                <div class="avatar">EA</div>
            </div>
        </header>


        <!-- Statistics Cards -->
        <section class="stats-grid">

            <div class="stat-card">
                <h3>Total Assigned Cases</h3>
                <p class="stat-number">24</p>
                <span>All assigned businesses</span>
            </div>

            <div class="stat-card">
                <h3>Pending Cases</h3>
                <p class="stat-number">8</p>
                <span>Awaiting your review</span>
            </div>

            <div class="stat-card">
                <h3>In Progress</h3>
                <p class="stat-number">10</p>
                <span>Currently being processed</span>
            </div>

            <div class="stat-card">
                <h3>Completed Cases</h3>
                <p class="stat-number">6</p>
                <span>Successfully completed</span>
            </div>

        </section>


        <!-- Cases Table -->
        <section class="content-section">

            <div class="section-header">
                <h2>Recent Cases</h2>
                <a href="cases.php">View All</a>
            </div>

            <table>
                <thead>
                    <tr>
                        <th>Business Name</th>
                        <th>Entrepreneur</th>
                        <th>Service Requested</th>
                        <th>Status</th>
                        <th>Action</th>
                    </tr>
                </thead>

                <tbody>
                    <tr>
                        <td>GreenHarvest Farms</td>
                        <td>Kwame Mensah</td>
                        <td>Business Registration</td>
                        <td><span class="status pending">Pending</span></td>
                        <td><a href="case-details.php">Review</a></td>
                    </tr>

                    <tr>
                        <td>AgroFresh Ltd.</td>
                        <td>Abena Owusu</td>
                        <td>FDA Certification</td>
                        <td><span class="status progress">In Progress</span></td>
                        <td><a href="case-details.php">View</a></td>
                    </tr>

                    <tr>
                        <td>Golden Grain Enterprise</td>
                        <td>Yaw Boateng</td>
                        <td>Business Advisory</td>
                        <td><span class="status pending">Pending</span></td>
                        <td><a href="case-details.php">Review</a></td>
                    </tr>

                    <tr>
                        <td>FreshRoots Ghana</td>
                        <td>Akosua Addo</td>
                        <td>GSA Certification</td>
                        <td><span class="status completed">Completed</span></td>
                        <td><a href="case-details.php">View</a></td>
                    </tr>
                </tbody>
            </table>

        </section>


        <!-- Upcoming Appointments -->
        <section class="content-section">

            <div class="section-header">
                <h2>Upcoming Appointments</h2>
                <a href="appointments.php">View All</a>
            </div>

            <div class="appointment-list">

                <div class="appointment-item">
                    <div>
                        <h3>GreenHarvest Farms</h3>
                        <p>Business Advisory Session</p>
                    </div>

                    <div class="appointment-date">
                        <strong>29 Nov</strong>
                        <span>10:00 AM</span>
                    </div>
                </div>

                <div class="appointment-item">
                    <div>
                        <h3>AgroFresh Ltd.</h3>
                        <p>Certification Consultation</p>
                    </div>

                    <div class="appointment-date">
                        <strong>30 Nov</strong>
                        <span>2:00 PM</span>
                    </div>
                </div>

            </div>

        </section>

    </main>

    <script src="../../js/adviser.js"></script>
    <script src="/js/vibrant-ui.js"></script>

</body>
</html>