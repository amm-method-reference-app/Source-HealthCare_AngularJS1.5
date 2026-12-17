'use strict';
// Patient registry, allergies and insurance coverage.
var conn = require('../db/connection');
var cfg = require('../config');
var errors = require('../lib/errors');
var v = require('../lib/validate');
var auth = require('./auth');
var audit = require('./audit');

function now() { return new Date().toISOString(); }

function clean(input) {
  var p = {};
  p.firstName = v.maxLen(v.required(input, 'firstName', 'First name'), 60, 'First name');
  p.lastName = v.maxLen(v.required(input, 'lastName', 'Last name'), 60, 'Last name');
  p.dob = v.isoDate(input.dob, 'Date of birth');
  if (p.dob > v.today()) { throw errors.validation('Date of birth cannot be in the future'); }
  p.sex = v.oneOf(input.sex, ['F', 'M', 'X'], 'Sex');
  p.phone = v.phone(input.phone || null);
  p.email = v.email(input.email || null);
  p.address = v.maxLen(input.address || null, 120, 'Address');
  p.city = v.maxLen(input.city || null, 60, 'City');
  p.state = input.state ? v.maxLen(String(input.state).toUpperCase(), 2, 'State') : null;
  p.zip = input.zip ? v.maxLen(input.zip, 10, 'ZIP') : null;
  return p;
}

function nextMrn() {
  var n = conn.get().scalar("SELECT COALESCE(MAX(CAST(SUBSTR(mrn, 4) AS INTEGER)), 100000) + 1 FROM patients");
  return 'MRN' + n;
}

function findDuplicates(p) {
  return conn.get().all('SELECT id, mrn, first_name, last_name, dob FROM patients WHERE LOWER(first_name) = ? AND LOWER(last_name) = ? AND dob = ?',
    [p.firstName.toLowerCase(), p.lastName.toLowerCase(), p.dob]);
}

function create(ctx, input, opts) {
  auth.authorize(ctx, 'patient.write');
  var p = clean(input);
  var dups = findDuplicates(p);
  if (dups.length && !(opts && opts.allowDuplicate)) {
    throw errors.conflict('Possible duplicate patient: ' + dups[0].mrn + ' (' + dups[0].first_name + ' ' + dups[0].last_name + '). Confirm to create anyway.');
  }
  var db = conn.get();
  return db.transaction(function () {
    var mrn = nextMrn();
    var r = db.run('INSERT INTO patients (mrn, first_name, last_name, dob, sex, phone, email, address, city, state, zip, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
      [mrn, p.firstName, p.lastName, p.dob, p.sex, p.phone, p.email, p.address, p.city, p.state, p.zip, now(), now()]);
    audit.record(ctx.username, 'patient.create', 'patient', r.lastId, 'success', mrn);
    return get(ctx, r.lastId, true);
  });
}

function update(ctx, id, input) {
  auth.authorize(ctx, 'patient.write');
  var db = conn.get();
  var existing = db.get('SELECT * FROM patients WHERE id = ?', [id]);
  if (!existing) { throw errors.notFound('Patient'); }
  var p = clean(input);
  var status = input.status ? v.oneOf(input.status, ['active', 'inactive', 'deceased'], 'Status') : existing.status;
  return db.transaction(function () {
    // optimistic concurrency: the client sends the version it loaded
    var r = db.run('UPDATE patients SET first_name=?, last_name=?, dob=?, sex=?, phone=?, email=?, address=?, city=?, state=?, zip=?, status=?, version=version+1, updated_at=? WHERE id=? AND version=?',
      [p.firstName, p.lastName, p.dob, p.sex, p.phone, p.email, p.address, p.city, p.state, p.zip, status, now(), id, input.version]);
    if (!r.changes) { throw errors.conflict('This patient was changed by another user. Reload and try again.'); }
    audit.record(ctx.username, 'patient.update', 'patient', id, 'success', existing.mrn);
    return get(ctx, id, true);
  });
}

function map(r) {
  return { id: r.id, mrn: r.mrn, firstName: r.first_name, lastName: r.last_name, dob: r.dob, sex: r.sex, phone: r.phone,
    email: r.email, address: r.address, city: r.city, state: r.state, zip: r.zip, status: r.status, version: r.version };
}

function get(ctx, id, skipAuth) {
  if (!skipAuth) { auth.authorize(ctx, 'patient.read'); }
  var db = conn.get();
  var r = db.get('SELECT * FROM patients WHERE id = ?', [id]);
  if (!r) { throw errors.notFound('Patient'); }
  var out = map(r);
  out.allergies = db.all('SELECT id, substance, allergy_class AS allergyClass, reaction, severity FROM allergies WHERE patient_id = ? AND active = 1 ORDER BY severity DESC', [id]);
  out.coverage = db.all('SELECT c.id, c.member_id AS memberId, c.effective_date AS effectiveDate, c.termination_date AS terminationDate, c.active, p.name AS planName, p.id AS planId FROM patient_coverage c JOIN insurance_plans p ON p.id = c.plan_id WHERE c.patient_id = ? ORDER BY c.active DESC, c.effective_date DESC', [id]);
  return out;
}

// Bounded search by name fragment, MRN, or DOB. Never returns more than cfg.searchLimit rows.
function search(ctx, q) {
  auth.authorize(ctx, 'patient.read');
  q = q || {};
  var where = [], params = [];
  if (q.name) {
    var like = '%' + String(q.name).toLowerCase().replace(/[%_]/g, '') + '%';
    where.push('(LOWER(last_name) LIKE ? OR LOWER(first_name) LIKE ?)'); params.push(like, like);
  }
  if (q.mrn) { where.push('mrn = ?'); params.push(String(q.mrn).toUpperCase()); }
  if (q.dob) { where.push('dob = ?'); params.push(v.isoDate(q.dob, 'Date of birth')); }
  if (q.status) { where.push('status = ?'); params.push(q.status); }
  var limit = Math.min(parseInt(q.limit, 10) || cfg.searchLimit, cfg.searchLimit);
  params.push(limit + 1);
  var rows = conn.get().all('SELECT * FROM patients' + (where.length ? ' WHERE ' + where.join(' AND ') : '') + ' ORDER BY last_name, first_name LIMIT ?', params);
  var truncated = rows.length > limit;
  if (truncated) { rows = rows.slice(0, limit); }
  return { items: rows.map(map), truncated: truncated, limit: limit };
}

function addAllergy(ctx, patientId, input) {
  auth.authorize(ctx, 'clinical.write');
  var db = conn.get();
  if (!db.get('SELECT id FROM patients WHERE id = ?', [patientId])) { throw errors.notFound('Patient'); }
  var substance = v.maxLen(v.required(input, 'substance', 'Substance'), 80, 'Substance');
  var severity = v.oneOf(input.severity, ['mild', 'moderate', 'severe'], 'Severity');
  return db.transaction(function () {
    var dup = db.get('SELECT id FROM allergies WHERE patient_id = ? AND LOWER(substance) = ? AND active = 1', [patientId, substance.toLowerCase()]);
    if (dup) { throw errors.conflict('That allergy is already recorded'); }
    var r = db.run('INSERT INTO allergies (patient_id, substance, allergy_class, reaction, severity, created_at) VALUES (?,?,?,?,?,?)',
      [patientId, substance, input.allergyClass || null, input.reaction || null, severity, now()]);
    audit.record(ctx.username, 'allergy.add', 'patient', patientId, 'success', substance);
    return { id: r.lastId };
  });
}

function removeAllergy(ctx, allergyId) {
  auth.authorize(ctx, 'clinical.write');
  var db = conn.get();
  var a = db.get('SELECT * FROM allergies WHERE id = ? AND active = 1', [allergyId]);
  if (!a) { throw errors.notFound('Allergy'); }
  db.transaction(function () {
    db.run('UPDATE allergies SET active = 0 WHERE id = ?', [allergyId]);
    audit.record(ctx.username, 'allergy.remove', 'patient', a.patient_id, 'success', a.substance);
  });
  return { removed: true };
}

function addCoverage(ctx, patientId, input) {
  auth.authorize(ctx, 'patient.write');
  var db = conn.get();
  if (!db.get('SELECT id FROM patients WHERE id = ?', [patientId])) { throw errors.notFound('Patient'); }
  var plan = db.get('SELECT id FROM insurance_plans WHERE id = ? AND active = 1', [input.planId]);
  if (!plan) { throw errors.validation('Choose an active insurance plan'); }
  var memberId = v.maxLen(v.required(input, 'memberId', 'Member ID'), 30, 'Member ID');
  var eff = v.isoDate(input.effectiveDate, 'Effective date');
  return db.transaction(function () {
    // a patient has at most one active coverage per plan; the previous one is terminated
    db.run('UPDATE patient_coverage SET active = 0, termination_date = ? WHERE patient_id = ? AND plan_id = ? AND active = 1', [eff, patientId, input.planId]);
    var r = db.run('INSERT INTO patient_coverage (patient_id, plan_id, member_id, effective_date, active) VALUES (?,?,?,?,1)', [patientId, input.planId, memberId, eff]);
    audit.record(ctx.username, 'coverage.add', 'patient', patientId, 'success', memberId);
    return { id: r.lastId };
  });
}

function listPlans(ctx) {
  auth.authorize(ctx, 'patient.read');
  return conn.get().all('SELECT id, name, payer, copay_cents AS copayCents, coinsurance_pct AS coinsurancePct, deductible_cents AS deductibleCents FROM insurance_plans WHERE active = 1 ORDER BY name');
}

// Everything linked to one patient, for the chart summary screen.
function timeline(ctx, patientId) {
  auth.authorize(ctx, 'patient.read');
  var db = conn.get();
  var out = { appointments: [], encounters: [], invoices: [], prescriptions: [], labs: [] };
  out.appointments = db.all('SELECT a.id, a.start_at AS startAt, a.status, a.type, p.name AS provider FROM appointments a JOIN providers p ON p.id = a.provider_id WHERE a.patient_id = ? ORDER BY a.start_at DESC LIMIT 10', [patientId]);
  out.invoices = db.all('SELECT id, number, total_cents AS totalCents, paid_cents AS paidCents, status FROM invoices WHERE patient_id = ? ORDER BY id DESC LIMIT 10', [patientId]);
  var canClinical = true;
  try { auth.authorize(ctx, 'clinical.read'); } catch (e) { canClinical = false; }
  if (canClinical) {
    out.encounters = db.all('SELECT id, started_at AS startedAt, status FROM encounters WHERE patient_id = ? ORDER BY id DESC LIMIT 10', [patientId]);
    out.prescriptions = db.all('SELECT r.id, m.name AS medication, r.status, r.dose_mg AS doseMg FROM prescriptions r JOIN medications m ON m.id = r.medication_id WHERE r.patient_id = ? ORDER BY r.id DESC LIMIT 10', [patientId]);
    out.labs = db.all('SELECT o.id, t.name AS test, o.status FROM lab_orders o JOIN lab_tests t ON t.code = o.test_code WHERE o.patient_id = ? ORDER BY o.id DESC LIMIT 10', [patientId]);
  }
  return out;
}

module.exports = { create: create, update: update, get: get, search: search, addAllergy: addAllergy, removeAllergy: removeAllergy,
  addCoverage: addCoverage, listPlans: listPlans, timeline: timeline, findDuplicates: findDuplicates };
