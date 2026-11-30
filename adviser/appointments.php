<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Appointments | Agricare</title>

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
            <a href="cases.php">My Cases</a>
            <a href="appointments.php" class="active">Appointments</a>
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
                <h1>Appointment Management</h1>
                <p>Schedule and manage meetings with entrepreneurs.</p>
            </div>

            <div class="profile">
                <span>Enterprise Adviser</span>
                <div class="avatar">EA</div>
            </div>
        </header>


        <!-- Statistics -->
        <section class="stats-grid">

            <div class="stat-card">
                <h3>Total Appointments</h3>
                <p class="stat-number">12</p>
            </div>

            <div class="stat-card">
                <h3>Upcoming</h3>
                <p class="stat-number">5</p>
            </div>

            <div class="stat-card">
                <h3>Completed</h3>
                <p class="stat-number">6</p>
            </div>

            <div class="stat-card">
                <h3>Cancelled</h3>
                <p class="stat-number">1</p>
            </div>

        </section>


        <!-- Schedule Appointment -->
        <section class="content-section">

            <div class="section-header">
                <h2>Schedule an Appointment</h2>
            </div>

            <form id="appointmentForm">

                <div class="form-grid">

                    <div class="form-group">
                        <label for="businessName">Business/Entrepreneur</label>

                        <select id="businessName" required>
                            <option value="">Select business</option>
                            <option>GreenHarvest Farms</option>
                            <option>AgroFresh Ltd.</option>
                            <option>Golden Grain Enterprise</option>
                            <option>FreshRoots Ghana</option>
                            <option>AgriGold Ventures</option>
                        </select>
                    </div>


                    <div class="form-group">
                        <label for="appointmentType">Appointment Type</label>

                        <select id="appointmentType" required>
                            <option value="">Select appointment type</option>
                            <option>Business Advisory</option>
                            <option>Registration Consultation</option>
                            <option>Certification Consultation</option>
                            <option>Follow-up Meeting</option>
                        </select>
                    </div>


                    <div class="form-group">
                        <label for="appointmentDate">Date</label>
                        <input type="date" id="appointmentDate" required>
                    </div>


                    <div class="form-group">
                        <label for="appointmentTime">Time</label>
                        <input type="time" id="appointmentTime" required>
                    </div>


                    <div class="form-group">
                        <label for="appointmentLocation">Location</label>

                        <select id="appointmentLocation" required>
                            <option value="">Select location</option>
                            <option>Office Meeting</option>
                            <option>Virtual Meeting</option>
                            <option>Business Location</option>
                        </select>
                    </div>


                    <div class="form-group">
                        <label for="appointmentNotes">Notes</label>
                        <input
                            type="text"
                            id="appointmentNotes"
                            placeholder="Additional information"
                        >
                    </div>

                </div>

                <button type="submit" class="btn-primary">
                    Schedule Appointment
                </button>

            </form>

        </section>


        <!-- Appointments Table -->
        <section class="content-section">

            <div class="section-header">
                <h2>Upcoming Appointments</h2>
            </div>


            <div class="filter-bar">

                <input
                    type="text"
                    id="appointmentSearch"
                    placeholder="Search business..."
                >

                <select id="appointmentStatusFilter">
                    <option value="all">All Statuses</option>
                    <option value="scheduled">Scheduled</option>
                    <option value="completed">Completed</option>
                    <option value="cancelled">Cancelled</option>
                </select>

            </div>


            <table id="appointmentsTable">

                <thead>
                    <tr>
                        <th>Business</th>
                        <th>Appointment Type</th>
                        <th>Date</th>
                        <th>Time</th>
                        <th>Location</th>
                        <th>Status</th>
                        <th>Action</th>
                    </tr>
                </thead>

                <tbody>

                    <tr>
                        <td>GreenHarvest Farms</td>
                        <td>Business Advisory</td>
                        <td>29 Nov 2026</td>
                        <td>10:00 AM</td>
                        <td>Office Meeting</td>
                        <td><span class="status progress">Scheduled</span></td>
                        <td>
                            <button onclick="cancelAppointment(this)">
                                Cancel
                            </button>
                        </td>
                    </tr>

                    <tr>
                        <td>AgroFresh Ltd.</td>
                        <td>Certification Consultation</td>
                        <td>30 Nov 2026</td>
                        <td>2:00 PM</td>
                        <td>Virtual Meeting</td>
                        <td><span class="status progress">Scheduled</span></td>
                        <td>
                            <button onclick="cancelAppointment(this)">
                                Cancel
                            </button>
                        </td>
                    </tr>

                    <tr>
                        <td>Golden Grain Enterprise</td>
                        <td>Follow-up Meeting</td>
                        <td>02 Dec 2026</td>
                        <td>11:00 AM</td>
                        <td>Business Location</td>
                        <td><span class="status completed">Completed</span></td>
                        <td>—</td>
                    </tr>

                    <tr>
                        <td>FreshRoots Ghana</td>
                        <td>Business Advisory</td>
                        <td>03 Dec 2026</td>
                        <td>9:00 AM</td>
                        <td>Office Meeting</td>
                        <td><span class="status pending">Scheduled</span></td>
                        <td>
                            <button onclick="cancelAppointment(this)">
                                Cancel
                            </button>
                        </td>
                    </tr>

                </tbody>

            </table>

        </section>

    </main>

    <script src="../../js/adviser.js"></script>
    <script src="/js/vibrant-ui.js"></script>

</body>
</html>