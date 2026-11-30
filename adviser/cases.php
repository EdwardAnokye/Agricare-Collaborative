<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>My Cases | Agricare</title>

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
                <h1>My Cases</h1>
                <p>Manage and review businesses assigned to you.</p>
            </div>

            <div class="profile">
                <span>Enterprise Adviser</span>
                <div class="avatar">EA</div>
            </div>
        </header>


        <!-- Statistics -->
        <section class="stats-grid">

            <div class="stat-card">
                <h3>Total Cases</h3>
                <p class="stat-number">24</p>
            </div>

            <div class="stat-card">
                <h3>Pending</h3>
                <p class="stat-number">8</p>
            </div>

            <div class="stat-card">
                <h3>In Progress</h3>
                <p class="stat-number">10</p>
            </div>

            <div class="stat-card">
                <h3>Completed</h3>
                <p class="stat-number">6</p>
            </div>

        </section>


        <!-- Search and Filters -->
        <section class="content-section">

            <div class="section-header">
                <h2>Assigned Cases</h2>
            </div>

            <div class="filter-bar">

                <input
                    type="text"
                    id="searchInput"
                    placeholder="Search business name or entrepreneur..."
                >

                <select id="statusFilter">
                    <option value="all">All Statuses</option>
                    <option value="pending">Pending</option>
                    <option value="in progress">In Progress</option>
                    <option value="completed">Completed</option>
                </select>

                <select id="serviceFilter">
                    <option value="all">All Services</option>
                    <option value="business registration">Business Registration</option>
                    <option value="fda certification">FDA Certification</option>
                    <option value="gsa certification">GSA Certification</option>
                    <option value="business advisory">Business Advisory</option>
                </select>

            </div>


            <!-- Cases Table -->
            <table id="casesTable">

                <thead>
                    <tr>
                        <th>Business Name</th>
                        <th>Entrepreneur</th>
                        <th>Service Requested</th>
                        <th>Date Submitted</th>
                        <th>Status</th>
                        <th>Action</th>
                    </tr>
                </thead>

                <tbody>

                    <tr>
                        <td>GreenHarvest Farms</td>
                        <td>Kwame Mensah</td>
                        <td>Business Registration</td>
                        <td>20 Nov 2026</td>
                        <td><span class="status pending">Pending</span></td>
                        <td><a href="case-details.php">Review</a></td>
                    </tr>

                    <tr>
                        <td>AgroFresh Ltd.</td>
                        <td>Abena Owusu</td>
                        <td>FDA Certification</td>
                        <td>18 Nov 2026</td>
                        <td><span class="status progress">In Progress</span></td>
                        <td><a href="case-details.php">View</a></td>
                    </tr>

                    <tr>
                        <td>Golden Grain Enterprise</td>
                        <td>Yaw Boateng</td>
                        <td>Business Advisory</td>
                        <td>15 Nov 2026</td>
                        <td><span class="status pending">Pending</span></td>
                        <td><a href="case-details.php">Review</a></td>
                    </tr>

                    <tr>
                        <td>FreshRoots Ghana</td>
                        <td>Akosua Addo</td>
                        <td>GSA Certification</td>
                        <td>12 Nov 2026</td>
                        <td><span class="status completed">Completed</span></td>
                        <td><a href="case-details.php">View</a></td>
                    </tr>

                    <tr>
                        <td>AgriGold Ventures</td>
                        <td>Daniel Osei</td>
                        <td>Business Registration</td>
                        <td>10 Nov 2026</td>
                        <td><span class="status progress">In Progress</span></td>
                        <td><a href="case-details.php">View</a></td>
                    </tr>

                    <tr>
                        <td>Nature's Basket</td>
                        <td>Efua Asante</td>
                        <td>FDA Certification</td>
                        <td>8 Nov 2026</td>
                        <td><span class="status pending">Pending</span></td>
                        <td><a href="case-details.php">Review</a></td>
                    </tr>

                </tbody>

            </table>

        </section>

    </main>

    <script src="../../js/adviser.js"></script>
    <script src="/js/vibrant-ui.js"></script>

</body>
</html>