'use strict';
// Creates the demo database from schema.sql and fills it with synthetic data.
// Refuses to run against a file that already holds data. Demo passwords are random per run and are
// written to data/demo-accounts.txt (git-ignored); they are never written to the repository.
var fs = require('fs');
var path = require('path');
var Database = require('./database');
var cfg = require('../config');
var security = require('../lib/security');
var ref = require('./seed-data');

var MARKER = cfg.databaseMarker;
var FIRST = ['Maria', 'James', 'Aiko', 'Samuel', 'Fatima', 'Liam', 'Chen', 'Olga', 'Kwame', 'Sofia', 'Ravi', 'Hannah', 'Diego', 'Ingrid', 'Yusuf', 'Grace', 'Mateo', 'Nadia', 'Felix', 'Leah'];
var LAST = ['Carter', 'Nguyen', 'Okafor', 'Haddad', 'Rossi', 'Kowalski', 'Patel', 'Moreau', 'Tanaka', 'Silva', 'Brooks', 'Abbas', 'Novak', 'Reyes', 'Ellis', 'Fischer', 'Hart', 'Mensah', 'Quinn', 'Varga'];
var CITIES = ['Lakeview', 'Riverton', 'Maple Grove', 'Oakdale', 'Fairhaven'];

// deterministic PRNG so reruns of the seed give identical data
function rng(seed) {
  var s = seed >>> 0;
  return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

function seedDatabase(file, options) {
  options = options || {};
  var counts = {};
  if (fs.existsSync(file)) {
    var probe = new Database(file).open(false);
    var hasData = probe.scalar("SELECT COUNT(*) FROM sqlite_master WHERE name = 'meta'");
    var marker = hasData ? probe.scalar("SELECT value FROM meta WHERE key = 'marker'") : null;
    probe.close();
    if (marker !== null && marker !== undefined) {
      throw new Error('Refusing to seed: ' + file + ' already holds data (marker: ' + marker + '). Use scripts/reset-db to remove the demo database first.');
    }
    if (hasData === 0 && fs.statSync(file).size > 0) {
      throw new Error('Refusing to seed: ' + file + ' is not a CareConnect demo database.');
    }
  }
  var db = new Database(file).open(true);
  var schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
  db.exec(schema);
  var rand = rng(20160722);
  var pick = function (a) { return a[Math.floor(rand() * a.length)]; };
  var randInt = function (a, b) { return a + Math.floor(rand() * (b - a + 1)); };
  var iso = function (d) { return d.toISOString().slice(0, 10); };
  var passwords = {};

  db.transaction(function () {
    db.run('INSERT INTO meta (key, value) VALUES (?,?)', ['marker', MARKER]);
    db.run('INSERT INTO meta (key, value) VALUES (?,?)', ['seeded_at', new Date().toISOString()]);
    db.run('INSERT INTO meta (key, value) VALUES (?,?)', ['synthetic', 'true']);

    Object.keys(security.PERMISSIONS).forEach(function (code) {
      db.run('INSERT INTO permissions (code, description) VALUES (?,?)', [code, security.PERMISSIONS[code]]);
    });
    Object.keys(security.ROLE_GRANTS).forEach(function (role) {
      db.run('INSERT INTO roles (name, description) VALUES (?,?)', [role, security.ROLE_DESCRIPTIONS[role]]);
      security.ROLE_GRANTS[role].forEach(function (p) {
        db.run('INSERT INTO role_permissions (role, permission) VALUES (?,?)', [role, p]);
      });
    });

    ref.providers.forEach(function (p) {
      db.run('INSERT INTO providers (name, specialty, npi) VALUES (?,?,?)', p);
    });
    ref.plans.forEach(function (p) {
      db.run('INSERT INTO insurance_plans (name, payer, copay_cents, coinsurance_pct, deductible_cents) VALUES (?,?,?,?,?)', p);
    });
    ref.icd.forEach(function (c) { db.run('INSERT INTO icd_codes (code, description) VALUES (?,?)', c); });
    ref.cpt.forEach(function (c) { db.run('INSERT INTO cpt_codes (code, description, fee_cents) VALUES (?,?,?)', c); });
    ref.medications.forEach(function (m) {
      db.run('INSERT INTO medications (name, drug_class, allergy_class, controlled, max_daily_mg) VALUES (?,?,?,?,?)', m);
    });
    ref.interactions.forEach(function (x) {
      var a = db.get('SELECT id FROM medications WHERE name = ?', [x[0]]).id;
      var b = db.get('SELECT id FROM medications WHERE name = ?', [x[1]]).id;
      db.run('INSERT INTO drug_interactions (med_a, med_b, severity, note) VALUES (?,?,?,?)', [Math.min(a, b), Math.max(a, b), x[2], x[3]]);
    });
    ref.labs.forEach(function (l) { db.run('INSERT INTO lab_tests (code, name, unit, low, high, crit_low, crit_high) VALUES (?,?,?,?,?,?,?)', l); });
    ref.settings.forEach(function (s) { db.run('INSERT INTO settings (key, value, description) VALUES (?,?,?)', s); });
    ref.letters.forEach(function (l) { db.run('INSERT INTO letter_templates (code, title, body) VALUES (?,?,?)', l); });

    // Users: one per role plus extra clinicians. Passwords are random per seed run.
    var now = new Date().toISOString();
    var userSpec = [
      ['admin', 'System Administrator', 'admin', null],
      ['dr.rennick', 'Dr. Alice Rennick', 'physician', 1], ['dr.velasquez', 'Dr. Omar Velasquez', 'physician', 2],
      ['dr.nandakumar', 'Dr. Priya Nandakumar', 'physician', 3], ['dr.lindqvist', 'Dr. Tomas Lindqvist', 'physician', 4],
      ['nurse.ellis', 'Nurse Grace Ellis', 'nurse', null], ['frontdesk.hart', 'Leah Hart', 'frontdesk', null],
      ['billing.mensah', 'Kwame Mensah', 'billing', null], ['billing.varga', 'Varga Novak', 'billing', null],
      ['manager.quinn', 'Quinn Reyes', 'billing_manager', null]
    ];
    userSpec.forEach(function (u) {
      var pw = security.randomPassword();
      passwords[u[0]] = pw;
      var salt = security.newSalt();
      db.run('INSERT INTO users (username, full_name, role, salt, hash, iterations, must_change, provider_id, created_at) VALUES (?,?,?,?,?,?,1,?,?)',
        [u[0], u[1], u[2], salt, security.hashPassword(pw, salt, cfg.pbkdf2Iterations), cfg.pbkdf2Iterations, u[3], now]);
    });

    // Patients with coverage, allergies and some clinical history.
    var NPATIENTS = options.patients || 120;
    var planIds = [1, 2, 3];
    var patientIds = [];
    for (var i = 0; i < NPATIENTS; i++) {
      var first = pick(FIRST), last = pick(LAST);
      var dob = new Date(Date.UTC(randInt(1935, 2016), randInt(0, 11), randInt(1, 28)));
      var sex = pick(['F', 'M', 'X']);
      var status = i % 37 === 0 ? 'inactive' : 'active';
      var city = pick(CITIES);
      var mrn = 'MRN' + (100001 + i);
      var r = db.run('INSERT INTO patients (mrn, first_name, last_name, dob, sex, phone, email, address, city, state, zip, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
        [mrn, first, last, iso(dob), sex, '555-' + String(randInt(100, 999)) + '-' + String(randInt(1000, 9999)),
          first.toLowerCase() + '.' + last.toLowerCase() + i + '@example.test', randInt(1, 999) + ' Example Street', city, 'ZZ', String(randInt(10000, 99999)), status, now, now]);
      patientIds.push(r.lastId);
      var plan = pick(planIds);
      db.run('INSERT INTO patient_coverage (patient_id, plan_id, member_id, effective_date, active) VALUES (?,?,?,?,1)',
        [r.lastId, plan, 'M' + (500000 + i), '2025-01-01']);
      if (rand() < 0.2) {
        db.run('INSERT INTO allergies (patient_id, substance, allergy_class, reaction, severity, created_at) VALUES (?,?,?,?,?,?)',
          [r.lastId, rand() < 0.5 ? 'Penicillin' : 'Ibuprofen', rand() < 0.5 ? 'Penicillin' : 'NSAID', 'rash', pick(['mild', 'moderate', 'severe']), now]);
      }
    }

    // Appointments spread across past and future two weeks, one encounter per completed visit.
    var NAPPT = options.appointments || 220;
    var base = new Date();
    for (var a = 0; a < NAPPT; a++) {
      var pid = pick(patientIds);
      var day = new Date(base.getTime() + randInt(-14, 14) * 86400000);
      var startAt = iso(day) + 'T' + String(randInt(8, 17)).padStart(2, '0') + ':' + pick(['00', '30']);
      var past = startAt.slice(0, 10) < iso(base);
      var status2 = past ? pick(['completed', 'completed', 'no_show', 'cancelled']) : pick(['scheduled', 'scheduled', 'cancelled']);
      var prov = randInt(1, 4);
      var clash = db.get("SELECT id FROM appointments WHERE provider_id = ? AND start_at = ? AND status IN ('scheduled','checked_in','completed')", [prov, startAt]);
      if (clash) { continue; }
      var ap = db.run('INSERT INTO appointments (patient_id, provider_id, start_at, duration_min, type, status, reason, cancel_reason, created_at) VALUES (?,?,?,?,?,?,?,?,?)',
        [pid, prov, startAt, pick([15, 30, 30, 45]), pick(['new-patient', 'follow-up', 'follow-up', 'procedure', 'telehealth']), status2,
          pick(['Annual check', 'Cough and fever', 'Medication review', 'Blood pressure follow-up']), status2 === 'cancelled' ? 'Patient request' : null, now]);
      if (status2 === 'completed') {
        var enc = db.run('INSERT INTO encounters (appointment_id, patient_id, provider_id, started_at, status, subjective, objective, assessment, plan, signed_at, signed_by) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
          [ap.lastId, pid, prov, startAt + ':00Z', 'signed', 'Synthetic history', 'Synthetic exam', 'Synthetic assessment', 'Synthetic plan', now, 2]);
        db.run('INSERT OR IGNORE INTO diagnoses (encounter_id, icd_code) VALUES (?,?)', [enc.lastId, pick(ref.icd)[0]]);
        var cpt = pick(ref.cpt.slice(0, 4));
        var fee = cpt[2];
        db.run('INSERT INTO encounter_procedures (encounter_id, cpt_code, units, fee_cents) VALUES (?,?,1,?)', [enc.lastId, cpt[0], fee]);
        var inv = db.run('INSERT INTO invoices (number, patient_id, encounter_id, total_cents, insurance_cents, adjustment_cents, paid_cents, status, issued_date, due_date, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
          ['INV-' + String(enc.lastId).padStart(6, '0'), pid, enc.lastId, fee, Math.max(0, fee - 2500), 0, 0, 'open', iso(day), iso(new Date(day.getTime() + 30 * 86400000)), now]);
        db.run('UPDATE encounters SET invoice_id = ? WHERE id = ?', [inv.lastId, enc.lastId]);
        db.run('INSERT INTO invoice_lines (invoice_id, cpt_code, description, units, amount_cents) VALUES (?,?,?,1,?)', [inv.lastId, cpt[0], cpt[1], fee]);
        db.run('INSERT INTO insurance_claims (claim_number, invoice_id, patient_id, plan_id, billed_cents, submitted_at) VALUES (?,?,?,?,?,?)',
          ['CLM-' + inv.lastId, inv.lastId, pid, 1, fee, now]);
        // patient share is what the insurer does not pay; a paid invoice has paid == patient share
        var share = fee - Math.max(0, fee - 2500);
        if (rand() < 0.4) {
          db.run("UPDATE invoices SET paid_cents = ?, status = 'paid' WHERE id = ?", [share, inv.lastId]);
          db.run("INSERT INTO payments (invoice_id, kind, amount_cents, method, status, created_by, approved_by, created_at) VALUES (?,?,?,?,'posted',?,?,?)",
            [inv.lastId, 'payment', share, 'card', 8, 8, now]);
        }
      }
    }

    // Lab orders on some encounters, with results.
    for (var l = 0; l < 80; l++) {
      var lp = pick(patientIds), lt = pick(ref.labs);
      var resultVal = Math.round((lt[3] + (lt[4] - lt[3]) * (rand() * 1.6 - 0.2)) * 10) / 10;
      var lo = db.run("INSERT INTO lab_orders (patient_id, test_code, status, ordered_by, ordered_at) VALUES (?,?,?,?,?)",
        [lp, lt[0], 'ordered', 2, now]);
      if (rand() < 0.7) {
        var flag = resultVal <= lt[5] ? 'critical-low' : resultVal >= lt[6] ? 'critical-high' : resultVal < lt[3] ? 'low' : resultVal > lt[4] ? 'high' : 'normal';
        db.run('INSERT INTO lab_results (order_id, value, flag, resulted_by, resulted_at) VALUES (?,?,?,?,?)', [lo.lastId, resultVal, flag, 6, now]);
        db.run("UPDATE lab_orders SET status = 'resulted' WHERE id = ?", [lo.lastId]);
      }
    }

    // Documents, tasks and notifications so every list has data.
    for (var d = 0; d < 40; d++) {
      var dp = pick(patientIds);
      var body = 'Synthetic document ' + d + ' for demo purposes only.\nNo real patient information.';
      db.run('INSERT INTO documents (patient_id, name, category, content, size_bytes, created_by, created_at) VALUES (?,?,?,?,?,?,?)',
        [dp, 'consent-' + d + '.txt', pick(['consent', 'referral', 'correspondence', 'other']), body, Buffer.byteLength(body), 6, now]);
    }
    for (var t = 0; t < 25; t++) {
      db.run('INSERT INTO tasks (title, patient_id, assigned_to, due_date, priority, created_by, created_at) VALUES (?,?,?,?,?,?,?)',
        ['Follow up on ' + pick(['lab results', 'referral', 'insurance query', 'consent form', 'refill request']), pick(patientIds), randInt(2, 6), iso(new Date(base.getTime() + randInt(1, 14) * 86400000)), pick(['low', 'normal', 'high']), 1, now]);
    }

    db.run("INSERT INTO audit_log (at, username, action, entity, outcome, detail) VALUES (?,?,?,?,?,?)", [now, 'system', 'seed', 'database', 'success', 'demo data created']);
  });

  var sum = {};
  ['patients', 'appointments', 'encounters', 'invoices', 'payments', 'lab_orders', 'documents', 'tasks', 'users', 'providers', 'insurance_plans', 'medications'].forEach(function (t) {
    sum[t] = db.count(t);
  });
  db.close();
  return { counts: sum, passwords: passwords };
}

module.exports = { seedDatabase: seedDatabase, MARKER: MARKER };

if (require.main === module) {
  var out = seedDatabase(cfg.databasePath);
  var lines = ['CareConnect demo accounts (SYNTHETIC - generated ' + new Date().toISOString() + ')', 'Do not reuse these passwords anywhere.', ''];
  Object.keys(out.passwords).forEach(function (u) { lines.push(u + '  ' + out.passwords[u]); });
  var dir = path.join(cfg.root, 'data');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'demo-accounts.txt'), lines.join('\n') + '\n');
  console.log(JSON.stringify(out.counts, null, 2));
  console.log('Demo accounts written to data/demo-accounts.txt');
}
