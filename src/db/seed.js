const fs = require('node:fs');
const path = require('node:path');
const { getDb, UPLOAD_DIR, ensureDirs, withTransaction } = require('./database');
const { initSchema } = require('./schema');
const { hashPassword } = require('../utils/security');

function createSamplePdf(fileName, title, bodyText) {
  ensureDirs();
  const fullPath = path.join(UPLOAD_DIR, fileName);
  if (fs.existsSync(fullPath)) return fullPath;

  // Minimal valid PDF document so browsers render it cleanly
  const safeText = (s) => String(s).replace(/[()\\]/g, '\\$&');
  const stream = `BT /F1 16 Tf 50 740 Td (${safeText(title)}) Tj /F1 11 Tf 0 -30 Td (${safeText(bodyText)}) Tj ET`;
  const objects = [
    '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj',
    '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj',
    '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj',
    `4 0 obj << /Length ${Buffer.byteLength(stream, 'utf8')} >> stream\n${stream}\nendstream endobj`,
    '5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj'
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj + '\n';
  }
  const xrefPos = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    pdf += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
  }
  pdf += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  fs.writeFileSync(fullPath, pdf, 'utf8');
  return fullPath;
}

function seedDatabase({ force = false } = {}) {
  initSchema();
  const db = getDb();

  const existingUsers = db.prepare('SELECT COUNT(*) AS cnt FROM users').get();
  if (existingUsers.cnt > 0 && !force) {
    return { seeded: false, reason: 'already_populated' };
  }

  const defaultPass = hashPassword('Password123!');

  withTransaction(() => {
    // 1. Roles (NFR-01: 6 core actors + Director from UI prototypes)
    const roles = [
      ['entrepreneur', 'Youth-Led Agribusiness Owner', 'Primary external beneficiary submitting requests, documents, appointments, and complaints'],
      ['adviser', 'Enterprise Adviser', 'Reviews cases, drafts/approves advisory guidance, manages appointments'],
      ['compliance', 'Compliance Specialist', 'Reviews regulatory documents and updates FDA/GSA/RGD guidance'],
      ['finance', 'Finance / Fee-Handling Staff', 'Records approved fees/payments, issues receipts, manages fee schedules'],
      ['programme_manager', 'Programme Manager', 'Monitors reports, pilot KPIs, and tracks complaints to resolution'],
      ['administrator', 'System Administrator', 'Manages user accounts, roles, permissions, backups, and audit logs'],
      ['director', 'Director of Business Support', 'Project sponsor overseeing approvals, programme KPIs, and management reports']
    ];
    const insertRole = db.prepare('INSERT OR IGNORE INTO roles (code, name, description) VALUES (?, ?, ?)');
    for (const r of roles) insertRole.run(...r);

    const roleMap = {};
    for (const row of db.prepare('SELECT id, code FROM roles').all()) {
      roleMap[row.code] = row.id;
    }

    // 2. Users
    const users = [
      ['director', 'Dr. Mensah', 'director@agricare.org', '0244000001'],
      ['adviser', 'A. Mensah', 'adviser@agricare.org', '0244000002'],
      ['compliance', 'E. Addo', 'compliance@agricare.org', '0244000003'],
      ['finance', 'F. Mensah', 'finance@agricare.org', '0244000004'],
      ['programme_manager', 'A. Arthur', 'manager@agricare.org', '0244000005'],
      ['administrator', 'K. Boateng', 'admin@agricare.org', '0244000006'],
      ['entrepreneur', 'Kwame Mensah', 'kwame@example.com', '0241000001'],
      ['entrepreneur', 'Abena Owusu', 'abena@example.com', '0241000002'],
      ['entrepreneur', 'Yaw Boateng', 'yaw@example.com', '0241000003'],
      ['entrepreneur', 'Akosua Addo', 'akosua@example.com', '0241000004'],
      ['entrepreneur', 'Daniel Osei', 'daniel@example.com', '0241000005'],
      ['entrepreneur', 'Efua Asante', 'efua@example.com', '0241000006'],
      ['entrepreneur', 'Kofi Adjei', 'kofi@example.com', '0241000007'],
      ['entrepreneur', 'Yaa Serwaa', 'yaa@example.com', '0241000008']
    ];
    const insertUser = db.prepare(
      'INSERT OR IGNORE INTO users (role_id, full_name, email, phone, password_hash) VALUES (?, ?, ?, ?, ?)'
    );
    for (const [roleCode, fullName, email, phone] of users) {
      insertUser.run(roleMap[roleCode], fullName, email, phone, defaultPass);
    }

    const userByEmail = {};
    for (const row of db.prepare('SELECT id, email FROM users').all()) {
      userByEmail[row.email] = row.id;
    }

    // 3. Districts & Value Chains (Pilot scope: 2 primary pilot districts + regions, 3 priority value chains + others)
    const districts = [
      ['Akuapem North', 'Eastern Region', 1],
      ['Ejisu Municipal', 'Ashanti Region', 1],
      ['Accra Metro', 'Greater Accra', 0],
      ['Tamale Metro', 'Northern Region', 0],
      ['Cape Coast Metro', 'Central Region', 0]
    ];
    const insertDistrict = db.prepare('INSERT OR IGNORE INTO districts (name, region, is_pilot) VALUES (?, ?, ?)');
    for (const d of districts) insertDistrict.run(...d);

    const valueChains = [
      ['Cocoa', 1],
      ['Grains', 1],
      ['Fruits', 1],
      ['Livestock', 0],
      ['Vegetables', 0]
    ];
    const insertVC = db.prepare('INSERT OR IGNORE INTO value_chains (name, is_priority) VALUES (?, ?)');
    for (const vc of valueChains) insertVC.run(...vc);

    const districtByName = {};
    for (const row of db.prepare('SELECT id, name FROM districts').all()) districtByName[row.name] = row.id;
    const vcByName = {};
    for (const row of db.prepare('SELECT id, name FROM value_chains').all()) vcByName[row.name] = row.id;

    // 4. Agencies, Services, Document Types, Service Requirements, Service Fees, Regulatory Guidance (D6)
    const agencies = [
      ['RGD', "Registrar-General's Department", 'Official business name, sole proprietorship, and company registration in Ghana.'],
      ['FDA', 'Food and Drugs Authority', 'Product registration, Progressive Licensing Scheme, and food/beverage facility safety compliance.'],
      ['GSA', 'Ghana Standards Authority', 'Product quality standards testing, certification, and conformity marks.'],
      ['AGRICARE', 'Agricare Youth Centre', 'Enterprise advisory support, business formalization coaching, and market linkage services.']
    ];
    const insertAgency = db.prepare('INSERT OR IGNORE INTO agencies (code, name, description) VALUES (?, ?, ?)');
    for (const a of agencies) insertAgency.run(...a);

    const agencyByCode = {};
    for (const row of db.prepare('SELECT id, code FROM agencies').all()) agencyByCode[row.code] = row.id;

    const services = [
      ['RGD', 'BUS_REG', 'Business Registration', 'registration', 'Formalize your agribusiness with the Registrar-General’s Department (Sole Proprietorship or Limited Liability).', 7, 1],
      ['FDA', 'FDA_CERT', 'FDA Certification', 'certification', 'FDA product registration and Progressive Licensing Scheme compliance for processed foods and beverages.', 10, 1],
      ['GSA', 'GSA_CERT', 'GSA Certification', 'certification', 'Ghana Standards Authority quality testing and product certification mark.', 9, 1],
      ['AGRICARE', 'BUS_ADV', 'Business Advisory', 'advisory', 'One-on-one enterprise advisory, business planning, financial readiness, and buyer linkage preparation.', 5, 0],
      ['AGRICARE', 'PROJ_CERT', 'Project Certification', 'certification', 'Agricare project verification and compliance readiness certification for partner buyers.', 6, 1]
    ];
    const insertService = db.prepare(
      'INSERT OR IGNORE INTO services (agency_id, code, name, category, description, estimated_days, requires_compliance) VALUES (?, ?, ?, ?, ?, ?, ?)'
    );
    for (const [agCode, code, name, cat, desc, days, reqComp] of services) {
      insertService.run(agencyByCode[agCode], code, name, cat, desc, days, reqComp);
    }

    const serviceByCode = {};
    for (const row of db.prepare('SELECT id, code FROM services').all()) serviceByCode[row.code] = row.id;

    // Service Fees (Separate official_agency_fee vs agricare_service_charge per Section 1.3)
    const existingFees = db.prepare('SELECT COUNT(*) AS cnt FROM service_fees').get();
    if (existingFees.cnt === 0) {
      const feeSeed = [
        ['BUS_REG', 'official_agency_fee', 'RGD Official Registration Processing Fee', 100],
        ['BUS_REG', 'agricare_service_charge', 'Agricare Filing & Support Charge', 50],
        ['FDA_CERT', 'official_agency_fee', 'FDA Progressive Licensing / Product Fee', 100],
        ['FDA_CERT', 'agricare_service_charge', 'Agricare Compliance Preparation Charge', 100],
        ['GSA_CERT', 'official_agency_fee', 'GSA Testing & Certification Fee', 100],
        ['GSA_CERT', 'agricare_service_charge', 'Agricare Standards Support Charge', 100],
        ['BUS_ADV', 'official_agency_fee', 'Official Regulatory Fee', 0],
        ['BUS_ADV', 'agricare_service_charge', 'Agricare Advisory Session Charge', 50],
        ['PROJ_CERT', 'official_agency_fee', 'Verification & Inspection Fee', 100],
        ['PROJ_CERT', 'agricare_service_charge', 'Agricare Certification Support Charge', 100]
      ];
      const insertFee = db.prepare(
        'INSERT INTO service_fees (service_id, fee_type, label, amount, updated_by) VALUES (?, ?, ?, ?, ?)'
      );
      for (const [sCode, fType, label, amt] of feeSeed) {
        insertFee.run(serviceByCode[sCode], fType, label, amt, userByEmail['finance@agricare.org']);
      }
    }

    // Document Types
    const docTypes = [
      ['REG_FORM', 'Business Registration Form', 'Completed RGD registration application form'],
      ['NATIONAL_ID', 'National ID', 'Valid Ghana Card of business owner(s)'],
      ['BUSINESS_PLAN', 'Business Plan', 'Brief agribusiness profile and operational plan'],
      ['PROD_SAMPLE_INFO', 'Product Specification Sheet', 'Ingredients, packaging, and production process details'],
      ['FACILITY_LAYOUT', 'Facility Sketch / Hygiene Plan', 'Processing facility floor plan and sanitation checklist'],
      ['TAX_TIN', 'TIN Certificate', 'GRA Taxpayer Identification Number record']
    ];
    const insertDocType = db.prepare('INSERT OR IGNORE INTO document_types (code, name, description) VALUES (?, ?, ?)');
    for (const dt of docTypes) insertDocType.run(...dt);

    const docTypeByCode = {};
    for (const row of db.prepare('SELECT id, code FROM document_types').all()) docTypeByCode[row.code] = row.id;

    // Service Requirements (checklists used by FR-04 automated completeness check)
    const reqs = [
      ['BUS_REG', 'REG_FORM', 1, 'Signed RGD Form A or Company Form'],
      ['BUS_REG', 'NATIONAL_ID', 1, 'Clear front/back scan of Ghana Card'],
      ['BUS_REG', 'BUSINESS_PLAN', 1, '1-2 page summary of business activities'],
      ['FDA_CERT', 'NATIONAL_ID', 1, 'Owner Ghana Card'],
      ['FDA_CERT', 'PROD_SAMPLE_INFO', 1, 'Label draft and ingredient breakdown'],
      ['FDA_CERT', 'FACILITY_LAYOUT', 1, 'Premises layout for inspection'],
      ['GSA_CERT', 'NATIONAL_ID', 1, 'Owner Ghana Card'],
      ['GSA_CERT', 'PROD_SAMPLE_INFO', 1, 'Product technical specifications'],
      ['BUS_ADV', 'BUSINESS_PLAN', 1, 'Current business profile or operational challenge summary'],
      ['PROJ_CERT', 'NATIONAL_ID', 1, 'Owner Ghana Card'],
      ['PROJ_CERT', 'BUSINESS_PLAN', 1, 'Project proposal and scope']
    ];
    const insertReq = db.prepare(
      'INSERT OR IGNORE INTO service_requirements (service_id, document_type_id, is_mandatory, notes) VALUES (?, ?, ?, ?)'
    );
    for (const [sCode, dCode, mand, notes] of reqs) {
      insertReq.run(serviceByCode[sCode], docTypeByCode[dCode], mand, notes);
    }

    // Regulatory Guidance steps (FR-01)
    const existingGuidance = db.prepare('SELECT COUNT(*) AS cnt FROM regulatory_guidance').get();
    if (existingGuidance.cnt === 0) {
      const guidanceSeed = [
        ['BUS_REG', 1, 'Verify Business Name Availability', 'Confirm your proposed agribusiness name is unique in the RGD registry.'],
        ['BUS_REG', 2, 'Prepare Registration Form & Ghana Card', 'Complete the Business Registration Form and attach your valid National ID and Business Plan.'],
        ['BUS_REG', 3, 'Pay Approved Fees & Obtain Receipt', 'Settle the official RGD fee (GHC 100) and Agricare filing support fee (GHC 50) via Finance Staff.'],
        ['BUS_REG', 4, 'Adviser & Compliance Submission Review', 'Your Enterprise Adviser reviews completeness and approves guidance before filing.'],
        ['FDA_CERT', 1, 'Determine Progressive Licensing Tier', 'Micro and small food processors qualify under the FDA Progressive Licensing Scheme.'],
        ['FDA_CERT', 2, 'Submit Facility & Product Documentation', 'Upload National ID, Product Specification Sheet, and Facility Hygiene Sketch.'],
        ['FDA_CERT', 3, 'Compliance Specialist & Adviser Inspection Prep', 'Compliance Specialist verifies label and sanitation requirements prior to FDA submission.'],
        ['GSA_CERT', 1, 'Identify Applicable Ghana Standard', 'Confirm the Ghana Standard code for your agricultural product (e.g. packaged honey, grains).'],
        ['GSA_CERT', 2, 'Submit Product Specification & Sample Details', 'Provide packaging details and National ID for GSA conformity testing.'],
        ['BUS_ADV', 1, 'Submit Business Profile & Advisory Need', 'Share your business plan and select a focus area (finance, operations, or buyer readiness).'],
        ['BUS_ADV', 2, 'Book Advisory Session', 'Schedule an office, virtual, or on-site consultation with your assigned Enterprise Adviser.'],
        ['PROJ_CERT', 1, 'Submit Project Verification Package', 'Upload National ID and project scope for Agricare verification review.']
      ];
      const insertGuidance = db.prepare(
        'INSERT INTO regulatory_guidance (service_id, step_number, step_title, instructions, updated_by) VALUES (?, ?, ?, ?, ?)'
      );
      for (const [sCode, num, title, instr] of guidanceSeed) {
        insertGuidance.run(serviceByCode[sCode], num, title, instr, userByEmail['compliance@agricare.org']);
      }
    }

    // 5. Case Statuses (D2)
    const statuses = [
      ['SUBMITTED', 'Submitted', 'pending', 1],
      ['READY_FOR_ADVISER_REVIEW', 'Pending Review', 'pending', 2],
      ['ACTION_REQUIRED', 'Action Required', 'pending', 3],
      ['PENDING_DOCUMENTS', 'Pending Documents', 'pending', 4],
      ['UNDER_REVIEW', 'In Progress', 'progress', 5],
      ['DECISION_PENDING', 'Decision Pending', 'progress', 6],
      ['COMPLETED', 'Completed', 'completed', 7],
      ['APPROVED', 'Approved', 'completed', 8],
      ['REJECTED', 'Rejected', 'rejected', 9]
    ];
    const insertStatus = db.prepare(
      'INSERT OR IGNORE INTO case_statuses (code, label, display_bucket, sort_order) VALUES (?, ?, ?, ?)'
    );
    for (const s of statuses) insertStatus.run(...s);

    // 6. Businesses (D1)
    const businessesSeed = [
      ['GH-00101', 'kwame@example.com', 'Akuapem North', 'Cocoa', 'GreenHarvest Farms', 'Kwame Mensah', 'Agricultural Enterprise', 'Eastern Region, Ghana', '024 555 0101', 'kwame@example.com'],
      ['GH-00102', 'abena@example.com', 'Ejisu Municipal', 'Fruits', 'AgroFresh Ltd.', 'Abena Owusu', 'Agro-Processing Ltd.', 'Kumasi, Ashanti Region', '024 555 0102', 'abena@example.com'],
      ['GH-00103', 'yaw@example.com', 'Tamale Metro', 'Grains', 'Golden Grain Enterprise', 'Yaw Boateng', 'Grain Aggregation', 'Tamale, Northern Region', '024 555 0103', 'yaw@example.com'],
      ['GH-00104', 'akosua@example.com', 'Cape Coast Metro', 'Fruits', 'FreshRoots Ghana', 'Akosua Addo', 'Horticulture Enterprise', 'Cape Coast, Central Region', '024 555 0104', 'akosua@example.com'],
      ['GH-00105', 'daniel@example.com', 'Accra Metro', 'Grains', 'AgriGold Ventures', 'Daniel Osei', 'Agribusiness Venture', 'Accra, Greater Accra', '024 555 0105', 'daniel@example.com'],
      ['GH-00106', 'efua@example.com', 'Akuapem North', 'Fruits', "Nature's Basket", 'Efua Asante', 'Food Processing', 'Eastern Region, Ghana', '024 555 0106', 'efua@example.com'],
      ['GH-00107', 'kofi@example.com', 'Ejisu Municipal', 'Cocoa', 'AgriBloom Ltd', 'Kofi Adjei', 'Cocoa Value Addition', 'Kumasi, Ashanti Region', '024 555 0107', 'kofi@example.com'],
      ['GH-00108', 'yaa@example.com', 'Accra Metro', 'Grains', 'SunCrop Foods', 'Yaa Serwaa', 'Packaged Foods', 'Accra, Greater Accra', '024 555 0108', 'yaa@example.com'],
      ['GH-00109', 'kwame@example.com', 'Akuapem North', 'Livestock', 'Kente Farms', 'Kwame Mensah', 'Mixed Agribusiness', 'Eastern Region, Ghana', '024 555 0109', 'kentefarms@example.com'],
      ['GH-00110', 'abena@example.com', 'Ejisu Municipal', 'Cocoa', 'AgriGrowth Ltd', 'Abena Owusu', 'Agricultural Enterprise', 'Kumasi, Ashanti Region', '024 555 0110', 'agrigrowth@example.com'],
      ['GH-00111', 'yaw@example.com', 'Tamale Metro', 'Grains', 'Sunrise Crops', 'Yaw Boateng', 'Crop Production', 'Tamale, Northern Region', '024 555 0111', 'sunrisecrops@example.com']
    ];

    const insertBiz = db.prepare(`
      INSERT OR IGNORE INTO businesses (
        business_ref, owner_user_id, district_id, value_chain_id,
        business_name, owner_name, business_type, location,
        contact_number, email, consent_given, consent_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, '2026-10-01T09:00:00Z')
    `);
    for (const [ref, ownerEmail, dist, vc, bName, oName, bType, loc, phone, email] of businessesSeed) {
      insertBiz.run(ref, userByEmail[ownerEmail], districtByName[dist], vcByName[vc], bName, oName, bType, loc, phone, email);
    }

    const bizByName = {};
    for (const row of db.prepare('SELECT id, business_name FROM businesses').all()) bizByName[row.business_name] = row.id;

    // 7. Buyers & Market Linkages (FR-17)
    const existingBuyers = db.prepare('SELECT COUNT(*) AS cnt FROM buyers').get();
    if (existingBuyers.cnt === 0) {
      const insertBuyer = db.prepare(
        'INSERT INTO buyers (name, category, district_id, contact_person, contact_phone, contact_email, requirements) VALUES (?, ?, ?, ?, ?, ?, ?)'
      );
      insertBuyer.run('Accra Fresh Mart', 'Supermarket Chain', districtByName['Accra Metro'], 'Nana Akua', '0302555111', 'procurement@accrafresh.gh', 'Requires FDA Progressive License & packaged labelling');
      insertBuyer.run('GoldCoast Cocoa Processors', 'Industrial Processor', districtByName['Ejisu Municipal'], 'Kojo Appiah', '0322555222', 'sourcing@goldcoastcocoa.gh', 'Requires RGD Registration & GSA quality grade');
      insertBuyer.run('Savanna Grain Exporters', 'Export Aggregator', districtByName['Tamale Metro'], 'Ibrahim Yakubu', '0372555333', 'trade@savannagrain.gh', 'Requires RGD Registration & moisture compliance certificate');

      const buyerRows = db.prepare('SELECT id, name FROM buyers').all();
      const insertBVC = db.prepare('INSERT OR IGNORE INTO buyer_value_chains (buyer_id, value_chain_id) VALUES (?, ?)');
      insertBVC.run(buyerRows[0].id, vcByName['Fruits']);
      insertBVC.run(buyerRows[0].id, vcByName['Vegetables']);
      insertBVC.run(buyerRows[1].id, vcByName['Cocoa']);
      insertBVC.run(buyerRows[2].id, vcByName['Grains']);

      const insertLinkage = db.prepare(
        'INSERT INTO market_linkages (business_id, buyer_id, status, notes, recorded_by) VALUES (?, ?, ?, ?, ?)'
      );
      insertLinkage.run(bizByName['GreenHarvest Farms'], buyerRows[1].id, 'introduced', 'Introduced for cocoa supply readiness once RGD registration completes.', userByEmail['adviser@agricare.org']);
      insertLinkage.run(bizByName['FreshRoots Ghana'], buyerRows[0].id, 'active', 'Supplying packaged produce weekly after GSA certification.', userByEmail['adviser@agricare.org']);
    }

    // 8. Cases (combining Adviser, Finance, and Director views seamlessly)
    const adviserId = userByEmail['adviser@agricare.org'];
    const directorId = userByEmail['director@agricare.org'];
    const financeId = userByEmail['finance@agricare.org'];
    const complianceId = userByEmail['compliance@agricare.org'];

    const casesSeed = [
      // Adviser primary case + Finance REQ-0452
      ['ABSS-2026-001', 'GreenHarvest Farms', 'BUS_REG', 'READY_FOR_ADVISER_REVIEW', 'Pending', 'Application for formal business registration and RGD filing support.', 150, '2026-11-20T09:30:00Z', null, 1.5],
      ['REQ-0452', 'GreenHarvest Farms', 'BUS_REG', 'READY_FOR_ADVISER_REVIEW', 'Pending', 'Application for registration of an agribusiness.', 150, '2026-11-14T10:00:00Z', null, 2.0],
      ['REQ-0448', 'AgriBloom Ltd', 'FDA_CERT', 'UNDER_REVIEW', 'Pending', 'FDA Progressive Licensing Scheme submission for processed cocoa.', 200, '2026-11-08T09:00:00Z', null, 3.5],
      ['REQ-0439', 'FreshRoots Ghana', 'BUS_REG', 'COMPLETED', 'Approved', 'Registration of a fresh produce business.', 150, '2026-11-07T08:30:00Z', '2026-11-12T16:00:00Z', 4.0],
      ['REQ-0431', 'SunCrop Foods', 'GSA_CERT', 'COMPLETED', 'Approved', 'GSA product quality certification for packaged grains.', 200, '2026-11-07T11:00:00Z', '2026-11-14T15:30:00Z', 5.0],
      ['REQ-0460', 'Kente Farms', 'BUS_REG', 'READY_FOR_ADVISER_REVIEW', 'Pending', 'Business registration support request.', 150, '2026-11-18T12:00:00Z', null, 1.0],
      // Remaining cases shown on Adviser My Cases
      ['ABSS-2026-002', 'AgroFresh Ltd.', 'FDA_CERT', 'UNDER_REVIEW', 'Pending', 'FDA certification for packaged fruit juice.', 200, '2026-11-18T10:15:00Z', null, 3.0],
      ['ABSS-2026-003', 'Golden Grain Enterprise', 'BUS_ADV', 'READY_FOR_ADVISER_REVIEW', 'Pending', 'Advisory request on grain storage and buyer readiness.', 50, '2026-11-15T14:00:00Z', null, 1.0],
      ['ABSS-2026-004', 'FreshRoots Ghana', 'GSA_CERT', 'COMPLETED', 'Approved', 'GSA certification for packaged fresh produce.', 200, '2026-11-12T09:00:00Z', '2026-11-19T14:00:00Z', 4.5],
      ['ABSS-2026-005', 'AgriGold Ventures', 'BUS_REG', 'UNDER_REVIEW', 'Pending', 'RGD company incorporation assistance.', 150, '2026-11-10T11:30:00Z', null, 2.5],
      ['ABSS-2026-006', "Nature's Basket", 'FDA_CERT', 'READY_FOR_ADVISER_REVIEW', 'Pending', 'FDA registration for dried fruit packs.', 200, '2026-11-08T15:00:00Z', null, 1.5],
      // Director Approvals sample cases (REQ-001 to REQ-005)
      ['REQ-002', 'AgriGrowth Ltd', 'PROJ_CERT', 'DECISION_PENDING', 'Pending', 'Request for certification of an agricultural project.', 200, '2026-11-15T09:00:00Z', null, 3.0],
      ['REQ-004', 'Sunrise Crops', 'BUS_ADV', 'REJECTED', 'Rejected', 'Request for agricultural business advisory support.', 50, '2026-11-17T10:00:00Z', '2026-11-19T12:00:00Z', 2.0],
      ['REQ-005', 'Kente Farms', 'PROJ_CERT', 'DECISION_PENDING', 'Pending', 'Request for project verification and certification.', 200, '2026-11-18T11:00:00Z', null, 2.5]
    ];

    const insertCase = db.prepare(`
      INSERT OR IGNORE INTO cases (
        case_ref, business_id, service_id, assigned_adviser_id, status_code,
        approval_status, description, fee_total_shown, fee_shown_at,
        staff_hours, created_at, updated_at, completed_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const [ref, bName, sCode, st, appSt, desc, fee, created, completed, hrs] of casesSeed) {
      insertCase.run(
        ref,
        bizByName[bName],
        serviceByCode[sCode],
        adviserId,
        st,
        appSt,
        desc,
        fee,
        created,
        hrs,
        created,
        completed || created,
        completed
      );
    }

    const caseByRef = {};
    for (const row of db.prepare('SELECT id, case_ref, business_id FROM cases').all()) {
      caseByRef[row.case_ref] = row;
    }

    // 9. Documents for ABSS-2026-001 (and other cases) so View Document works
    const existingDocs = db.prepare('SELECT COUNT(*) AS cnt FROM documents').get();
    if (existingDocs.cnt === 0) {
      const f1 = createSamplePdf('ABSS-2026-001-registration-form.pdf', 'GreenHarvest Farms - Business Registration Form', 'RGD Application Form submitted by Kwame Mensah on 20 Nov 2026.');
      const f2 = createSamplePdf('ABSS-2026-001-national-id.pdf', 'Kwame Mensah - National ID (Ghana Card)', 'Verified Ghana Card copy for GreenHarvest Farms owner.');
      const f3 = createSamplePdf('ABSS-2026-001-business-plan.pdf', 'GreenHarvest Farms - Business Plan', 'Cocoa and horticultural agribusiness growth plan for Eastern Region pilot.');

      const insertDoc = db.prepare(`
        INSERT INTO documents (case_id, business_id, document_type_id, file_name, file_path, mime_type, file_size, is_readable, review_status, uploaded_by, uploaded_at)
        VALUES (?, ?, ?, ?, ?, 'application/pdf', ?, 1, ?, ?, '2026-11-20T09:35:00Z')
      `);
      const c1 = caseByRef['ABSS-2026-001'];
      const kwameId = userByEmail['kwame@example.com'];
      insertDoc.run(c1.id, c1.business_id, docTypeByCode['REG_FORM'], 'Business Registration Form.pdf', f1, fs.statSync(f1).size, 'complete', kwameId);
      insertDoc.run(c1.id, c1.business_id, docTypeByCode['NATIONAL_ID'], 'National ID.pdf', f2, fs.statSync(f2).size, 'complete', kwameId);
      insertDoc.run(c1.id, c1.business_id, docTypeByCode['BUSINESS_PLAN'], 'Business Plan.pdf', f3, fs.statSync(f3).size, 'complete', kwameId);

      db.prepare('INSERT INTO document_checks (case_id, result, missing_items, checked_by) VALUES (?, ?, ?, ?)').run(
        c1.id,
        'complete',
        '[]',
        adviserId
      );
    }

    // 10. Appointments (D2) matching adviser/appointments.php & dashboard.php
    const existingAppts = db.prepare('SELECT COUNT(*) AS cnt FROM appointments').get();
    if (existingAppts.cnt === 0) {
      const insertAppt = db.prepare(`
        INSERT INTO appointments (case_id, business_id, adviser_id, appointment_type, appointment_date, appointment_time, location, notes, status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      insertAppt.run(caseByRef['ABSS-2026-001'].id, bizByName['GreenHarvest Farms'], adviserId, 'Business Advisory', '2026-11-29', '10:00', 'Office Meeting', 'Review RGD registration checklist', 'scheduled');
      insertAppt.run(caseByRef['ABSS-2026-002'].id, bizByName['AgroFresh Ltd.'], adviserId, 'Certification Consultation', '2026-11-30', '14:00', 'Virtual Meeting', 'FDA Progressive Licensing steps', 'scheduled');
      insertAppt.run(caseByRef['ABSS-2026-003'].id, bizByName['Golden Grain Enterprise'], adviserId, 'Follow-up Meeting', '2026-12-02', '11:00', 'Business Location', 'Initial site visit completed', 'completed');
      insertAppt.run(caseByRef['ABSS-2026-004'].id, bizByName['FreshRoots Ghana'], adviserId, 'Business Advisory', '2026-12-03', '09:00', 'Office Meeting', 'Buyer readiness review', 'scheduled');
    }

    // 11. Fee Transactions & Receipts (D4) matching AgriCare_Finance/script.js
    const existingTxns = db.prepare('SELECT COUNT(*) AS cnt FROM fee_transactions').get();
    if (existingTxns.cnt === 0) {
      const insertTxn = db.prepare(`
        INSERT INTO fee_transactions (case_id, business_id, txn_type, amount, service_charge, processing_fee, payment_method, reason, recorded_by, recorded_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      const insertReceipt = db.prepare(
        'INSERT INTO receipts (receipt_no, transaction_id, issued_by, issued_at) VALUES (?, ?, ?, ?)'
      );

      // Pending charges
      insertTxn.run(caseByRef['REQ-0452'].id, caseByRef['REQ-0452'].business_id, 'charge', 150, 50, 100, null, 'Business Registration approved fees', financeId, '2026-11-14T10:05:00Z');
      insertTxn.run(caseByRef['REQ-0460'].id, caseByRef['REQ-0460'].business_id, 'charge', 150, 50, 100, null, 'Business Registration approved fees', financeId, '2026-11-18T12:05:00Z');

      // Paid transactions + Receipts
      const paidSeed = [
        ['REQ-0448', 200, 100, 100, 'Mobile Money', 'FDA Certification fee payment', '2026-11-08', 'RCT-0093'],
        ['REQ-0439', 150, 50, 100, 'Cash', 'Business Registration fee payment', '2026-11-07', 'RCT-0092'],
        ['REQ-0431', 200, 100, 100, 'Bank Transfer', 'GSA Certification fee payment', '2026-11-07', 'RCT-0091']
      ];
      for (const [ref, amt, sc, pf, method, reason, dt, rctNo] of paidSeed) {
        const c = caseByRef[ref];
        insertTxn.run(c.id, c.business_id, 'charge', amt, sc, pf, null, `${ref} approved service fee`, financeId, `${dt}T08:00:00Z`);
        const payRes = insertTxn.run(c.id, c.business_id, 'payment', amt, sc, pf, method, reason, financeId, `${dt}T10:00:00Z`);
        insertReceipt.run(rctNo, Number(payRes.lastInsertRowid), financeId, `${dt}T10:00:00Z`);
      }
    }

    // 12. Advice Records & Compliance Reviews (FR-06, FR-11)
    const existingAdvice = db.prepare('SELECT COUNT(*) AS cnt FROM advice_records').get();
    if (existingAdvice.cnt === 0) {
      db.prepare(`
        INSERT INTO advice_records (case_id, author_id, content, requires_compliance, status, approved_by, approved_at, released_at)
        VALUES (?, ?, ?, 1, 'approved', ?, '2026-11-12T15:00:00Z', '2026-11-12T15:05:00Z')
      `).run(
        caseByRef['REQ-0439'].id,
        adviserId,
        'All RGD registration forms verified. Certificate collected and business ready for Accra Fresh Mart buyer onboarding.',
        adviserId
      );

      db.prepare(`
        INSERT INTO compliance_reviews (case_id, reviewer_id, decision, comments)
        VALUES (?, ?, 'compliant', 'Documents match FDA Progressive Licensing checklist requirements.')
      `).run(caseByRef['REQ-0448'].id, complianceId);
    }

    // 13. Complaints (FR-16)
    const existingComplaints = db.prepare('SELECT COUNT(*) AS cnt FROM complaints').get();
    if (existingComplaints.cnt === 0) {
      const cRes = db.prepare(`
        INSERT INTO complaints (complaint_ref, business_id, case_id, category, subject, description, status, submitted_by)
        VALUES ('CMP-2026-001', ?, ?, 'fee', 'Clarification on GSA sample testing charge', 'Requested breakdown between official GSA fee and Agricare support fee.', 'under_investigation', ?)
      `).run(bizByName['SunCrop Foods'], caseByRef['REQ-0431'].id, userByEmail['yaa@example.com']);

      db.prepare(`
        INSERT INTO complaint_actions (complaint_id, action_taken, new_status, performed_by)
        VALUES (?, 'Finance verified fee schedule and sent itemized receipt RCT-0091.', 'under_investigation', ?)
      `).run(Number(cRes.lastInsertRowid), userByEmail['manager@agricare.org']);
    }

    // 14. Notifications (FR-13)
    const existingNotifs = db.prepare('SELECT COUNT(*) AS cnt FROM notifications').get();
    if (existingNotifs.cnt === 0) {
      const insertNotif = db.prepare(
        'INSERT INTO notifications (user_id, case_id, channel, title, message) VALUES (?, ?, ?, ?, ?)'
      );
      insertNotif.run(directorId, caseByRef['REQ-002'].id, 'in_app', 'Approval Needed: REQ-002', 'AgriGrowth Ltd Project Certification is awaiting approval.');
      insertNotif.run(directorId, caseByRef['REQ-005'].id, 'in_app', 'Approval Needed: REQ-005', 'Kente Farms Project Certification is awaiting approval.');
      insertNotif.run(adviserId, caseByRef['ABSS-2026-001'].id, 'in_app', 'Case Ready for Review', 'GreenHarvest Farms uploaded all 3 required documents.');
      insertNotif.run(userByEmail['kwame@example.com'], caseByRef['ABSS-2026-001'].id, 'in_app', 'Documents Verified', 'Your documents for ABSS-2026-001 passed completeness check.');
    }

    // 15. Initial Case Status History & Audit Log entries (FR-09)
    const existingLogs = db.prepare('SELECT COUNT(*) AS cnt FROM audit_logs').get();
    if (existingLogs.cnt === 0) {
      db.prepare(`
        INSERT INTO case_status_history (case_id, old_status, new_status, changed_by, reason)
        VALUES (?, NULL, 'READY_FOR_ADVISER_REVIEW', ?, 'Initial pilot case submission with complete documents')
      `).run(caseByRef['ABSS-2026-001'].id, adviserId);

      db.prepare(`
        INSERT INTO audit_logs (user_id, user_role, action, entity_type, entity_id, case_id, new_values)
        VALUES (?, 'administrator', 'SYSTEM_SEED', 'system', 'pilot-seed', NULL, ?)
      `).run(userByEmail['admin@agricare.org'], JSON.stringify({ pilot: '16-week controlled pilot initialized' }));
    }
  });

  return { seeded: true };
}

if (require.main === module) {
  const result = seedDatabase({ force: false });
  console.log('Seed result:', result);
}

module.exports = { seedDatabase, createSamplePdf };
