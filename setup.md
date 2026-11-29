# Agricare Business Support System (ABSS) — Setup Guide

This guide explains how to install, configure, run, and test the Node.js + Express backend and connected frontend portals.

---

## 1. Prerequisites

- **Node.js**: v22.5+ / v24+ / v26+ (uses built-in `node:sqlite` and `node:test`; verified on **Node.js v26.10.0**)
- **npm**: v10+ (verified on **npm 11.19.1**)

---

## 2. Installation

From the repository root (`Agricare-Collaborative`):

```bash
npm install
```

This installs the backend dependencies (`express`, `cookie-parser`, `multer`).

---

## 3. Database & Seeding

The backend uses SQLite via Node's built-in `node:sqlite` (`DatabaseSync`) with 29 tables across the 7 ABSS data stores (`D1`–`D7`) and append-only immutability triggers (`NFR-07`).

When you start the server (`npm start`), it automatically initializes the schema and seeds pilot data if the database is empty. You can also seed manually at any time:

```bash
npm run seed
```

Runtime files are created inside `data/` (ignored by Git via `.gitignore`):
- `data/abss.sqlite` — SQLite database
- `data/uploads/` — Uploaded case documents (stored outside the web root, 5 MB limit)
- `data/backups/` — Database backup snapshots

---

## 4. Environment Variables (Optional)

All configuration has sensible defaults for local development:

| Variable | Default | Description |
|---|---|---|
| `PORT` | `3000` | HTTP port for the Express server |
| `ABSS_SECRET` | `agricare-abss-dev-secret-change-in-production` | HMAC secret for signing auth tokens (set a strong value in production) |
| `ABSS_DATA_DIR` | `./data` | Base directory for SQLite DB, uploads, and backups |
| `ABSS_DB_PATH` | `./data/abss.sqlite` | Path to SQLite database file |
| `ABSS_UPLOAD_DIR` | `./data/uploads` | Directory for uploaded documents |
| `ABSS_BACKUP_DIR` | `./data/backups` | Directory for SQLite backups |

---

## 5. Running the Server

Start the server:

```bash
npm start
```

Or run in watch mode during development:

```bash
npm run dev
```

Once running, open **http://localhost:3000** in your browser.

---

## 6. Portal URLs & Seeded Demo Accounts

All seeded accounts share the demo password: **`Password123!`**

| Role | Email | Landing Page |
|---|---|---|
| **Enterprise Adviser** | `adviser@agricare.org` | `/adviser/dashboard.php` |
| **Finance / Fee-Handling Staff** | `finance@agricare.org` | `/AgriCare_Finance/index.html` |
| **Director of Business Support** | `director@agricare.org` | `/director/dashboard.html` |
| **Youth-Led Agribusiness Owner** | `kwame@example.com` | `/public/workspace.html#entrepreneur` |
| **Compliance Specialist** | `compliance@agricare.org` | `/public/workspace.html#compliance` |
| **Programme Manager** | `manager@agricare.org` | `/public/workspace.html#manager` |
| **System Administrator** | `admin@agricare.org` | `/public/workspace.html#admin` |

> **Tip:** Visiting `http://localhost:3000/` gives you both standard email/password sign-in, Entrepreneur self-registration, and 1-click role portal login buttons.

Additional seeded entrepreneur accounts (all with password `Password123!`):
- `abena@example.com`, `yaw@example.com`, `akosua@example.com`, `daniel@example.com`, `efua@example.com`, `kofi@example.com`, `yaa@example.com`

---

## 7. Running Automated Tests

Run the automated test suite (uses an isolated temporary database so your `data/abss.sqlite` is untouched):

```bash
npm test
```

The suite in `tests/api.test.js` verifies:
- Health check & static portal routes (and confirms `data/` is not exposed)
- Role-based access control (`NFR-01`)
- Act 843 data protection consent (`NFR-02`) & fee-disclosure enforcement (`FR-02`)
- Support case submission, document uploads, and completeness checks (`FR-03`, `FR-04`)
- Adviser notes, case status transitions, and advice approval/release gate (`FR-05`, `FR-06`, `FR-11`)
- Appointment scheduling, double-booking prevention, and cancellation (`FR-15`)
- Finance fee payments, unique receipts, CSV export, reversals, and SQLite immutability triggers (`FR-07`, `FR-08`, `NFR-07`)
- Director approvals, management reports, complaints, guidance updates, and backups (`FR-10`, `FR-12`, `FR-16`, `FR-17`, `NFR-08`)

---

## 8. API Overview

- `GET /api/health` — Server & database health check
- `POST /api/auth/login`, `POST /api/auth/register`, `POST /api/auth/logout`, `GET /api/auth/me`
- `GET /api/knowledge/services`, `GET /api/knowledge/metadata`, `PUT /api/knowledge/fees/:feeId`, `PUT /api/knowledge/guidance/:guidanceId`, `POST /api/knowledge/services/:serviceId/guidance`
- `GET/POST /api/businesses`, `PUT /api/businesses/:id`
- `GET/POST /api/buyers`, `GET/POST /api/buyers/linkages`
- `GET /api/cases/adviser-dashboard`, `GET/POST /api/cases`, `GET /api/cases/:refOrId`, `PATCH /api/cases/:refOrId/status`, `POST /api/cases/:refOrId/notes`, `POST /api/cases/:refOrId/check-documents`, `POST /api/cases/:refOrId/advice`, `POST /api/cases/:refOrId/compliance-review`, `POST /api/cases/:refOrId/advice/:adviceId/approve`, `POST /api/cases/:refOrId/advice/:adviceId/release`
- `POST /api/documents/cases/:refOrId`, `GET /api/documents/:id/file`, `PATCH /api/documents/:id/review`
- `GET/POST /api/appointments`, `PATCH /api/appointments/:id/cancel`, `PATCH /api/appointments/:id/complete`
- `GET /api/finance/fees`, `POST /api/finance/payments`, `POST /api/finance/reversals`, `GET /api/finance/receipts/:refOrReceiptNo`, `GET /api/finance/export.csv`
- `GET/POST /api/complaints`, `POST /api/complaints/:id/actions`
- `GET /api/director/dashboard`, `GET /api/approvals`, `POST /api/approvals/:caseRef/decision`, `GET /api/reports`, `GET /api/reports/export.csv`
- `GET /api/notifications`, `PATCH /api/notifications/:id/read`, `PATCH /api/notifications/read-all`
- `GET /api/admin/roles`, `GET/POST/PATCH /api/admin/users`, `GET /api/admin/audit-logs`, `GET/POST /api/admin/backup(s)`
