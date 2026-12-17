'use strict';
// Encounters (SOAP notes), diagnoses, procedures, and prescriptions with allergy and interaction checks.
var conn = require('../db/connection');
var cfg = require('../config');
var errors = require('../lib/errors');
var v = require('../lib/validate');
var money = require('../lib/money');
var auth = require('./auth');
var audit = require('./audit');

function now() { return new Date().toISOString(); }

function openEncounter(ctx, input) {
  auth.authorize(ctx, 'clinical.write');
  var db = conn.get();
  var appt = input.appointmentId ? db.get('SELECT * FROM appointments WHERE id = ?', [input.appointmentId]) : null;
  var patientId = appt ? appt.patient_id : parseInt(input.patientId, 10);
  var providerId = appt ? appt.provider_id : (ctx.providerId || parseInt(input.providerId, 10));
  if (!db.get('SELECT id FROM patients WHERE id = ?', [patientId])) { throw errors.validation('Select a valid patient'); }
  if (!db.get('SELECT id FROM providers WHERE id = ? AND active = 1', [providerId])) { throw errors.validation('Select a valid provider'); }
  if (appt && appt.status !== 'checked_in') { throw errors.conflict('Check the patient in before opening an encounter'); }
  return db.transaction(function () {
    var r = db.run('INSERT INTO encounters (appointment_id, patient_id, provider_id, started_at) VALUES (?,?,?,?)',
      [appt ? appt.id : null, patientId, providerId, now()]);
    if (appt) { db.run("UPDATE appointments SET status = 'completed' WHERE id = ?", [appt.id]); }
    audit.record(ctx.username, 'encounter.open', 'encounter', r.lastId, 'success', 'patient ' + patientId);
    return { id: r.lastId };
  });
}

function getEncounter(ctx, id) {
  auth.authorize(ctx, 'clinical.read');
  var db = conn.get();
  var e = db.get('SELECT e.*, p.mrn, p.first_name, p.last_name, p.dob, pr.name AS provider FROM encounters e JOIN patients p ON p.id = e.patient_id JOIN providers pr ON pr.id = e.provider_id WHERE e.id = ?', [id]);
  if (!e) { throw errors.notFound('Encounter'); }
  return {
    id: e.id, status: e.status, startedAt: e.started_at, patientId: e.patient_id, mrn: e.mrn,
    patient: e.first_name + ' ' + e.last_name, dob: e.dob, provider: e.provider, version: e.version,
    subjective: e.subjective, objective: e.objective, assessment: e.assessment, plan: e.plan,
    signedAt: e.signed_at, invoiceId: e.invoice_id,
    diagnoses: db.all('SELECT d.icd_code AS code, i.description FROM diagnoses d JOIN icd_codes i ON i.code = d.icd_code WHERE d.encounter_id = ?', [id]),
    procedures: db.all('SELECT p.cpt_code AS code, c.description, p.units, p.fee_cents AS feeCents FROM encounter_procedures p JOIN cpt_codes c ON c.code = p.cpt_code WHERE p.encounter_id = ?', [id])
  };
}

function saveNotes(ctx, id, input) {
  auth.authorize(ctx, 'clinical.write');
  var db = conn.get();
  var e = db.get('SELECT * FROM encounters WHERE id = ?', [id]);
  if (!e) { throw errors.notFound('Encounter'); }
  if (e.status === 'signed') { throw errors.conflict('Signed encounters are read-only'); }
  var fields = ['subjective', 'objective', 'assessment', 'plan'];
  var vals = fields.map(function (f) { return v.maxLen(input[f] || null, 4000, f); });
  var r = db.run('UPDATE encounters SET subjective=?, objective=?, assessment=?, plan=?, version=version+1 WHERE id=? AND version=?',
    [vals[0], vals[1], vals[2], vals[3], id, input.version]);
  if (!r.changes) { throw errors.conflict('This encounter was changed by someone else. Reload and try again.'); }
  return { saved: true };
}

function addDiagnosis(ctx, id, code) {
  auth.authorize(ctx, 'clinical.write');
  var db = conn.get();
  var e = db.get('SELECT status FROM encounters WHERE id = ?', [id]);
  if (!e) { throw errors.notFound('Encounter'); }
  if (e.status === 'signed') { throw errors.conflict('Signed encounters are read-only'); }
  if (!db.get('SELECT code FROM icd_codes WHERE code = ?', [code])) { throw errors.validation('Unknown ICD-10 code'); }
  db.transaction(function () {
    db.run('INSERT OR IGNORE INTO diagnoses (encounter_id, icd_code) VALUES (?,?)', [id, code]);
    audit.record(ctx.username, 'encounter.diagnosis', 'encounter', id, 'success', code);
  });
  return { added: code };
}

function addProcedure(ctx, id, cptCode, units) {
  auth.authorize(ctx, 'clinical.write');
  var db = conn.get();
  var e = db.get('SELECT status FROM encounters WHERE id = ?', [id]);
  if (!e) { throw errors.notFound('Encounter'); }
  if (e.status === 'signed') { throw errors.conflict('Signed encounters are read-only'); }
  var cpt = db.get('SELECT * FROM cpt_codes WHERE code = ?', [cptCode]);
  if (!cpt) { throw errors.validation('Unknown CPT code'); }
  var u = v.intInRange(units, 1, 20, 'Units');
  db.transaction(function () {
    db.run('INSERT INTO encounter_procedures (encounter_id, cpt_code, units, fee_cents) VALUES (?,?,?,?)', [id, cptCode, u, cpt.fee_cents]);
    audit.record(ctx.username, 'encounter.procedure', 'encounter', id, 'success', cptCode + ' x' + u);
  });
  return { added: cptCode };
}

function signEncounter(ctx, id) {
  auth.authorize(ctx, 'clinical.write');
  var db = conn.get();
  var e = db.get('SELECT * FROM encounters WHERE id = ?', [id]);
  if (!e) { throw errors.notFound('Encounter'); }
  if (e.status === 'signed') { throw errors.conflict('Encounter is already signed'); }
  if (!e.assessment || !e.plan) { throw errors.validation('Assessment and plan are required before signing'); }
  var dx = db.scalar('SELECT COUNT(*) FROM diagnoses WHERE encounter_id = ?', [id]);
  if (!dx) { throw errors.validation('At least one diagnosis is required before signing'); }
  return db.transaction(function () {
    var lines = db.all('SELECT p.cpt_code, c.description, p.units, p.fee_cents FROM encounter_procedures p JOIN cpt_codes c ON c.code = p.cpt_code WHERE p.encounter_id = ?', [id]);
    var invoiceId = null;
    if (lines.length) {
      var billing = require('./billing');
      invoiceId = billing.createInvoiceForEncounter(ctx, e, lines);
    }
    db.run("UPDATE encounters SET status = 'signed', signed_at = ?, signed_by = ?, invoice_id = ?, version = version + 1 WHERE id = ?",
      [now(), ctx.id, invoiceId, id]);
    audit.record(ctx.username, 'encounter.sign', 'encounter', id, 'success', invoiceId ? 'invoice ' + invoiceId : 'no billable lines');
    return { signed: true, invoiceId: invoiceId };
  });
}

function medications(ctx) {
  auth.authorize(ctx, 'clinical.read');
  return conn.get().all('SELECT id, name, drug_class AS drugClass, allergy_class AS allergyClass, controlled, max_daily_mg AS maxDailyMg FROM medications ORDER BY name');
}

// Safety check used by prescribe() and exposed to the UI as a preview.
function safetyCheck(patientId, medicationId, doseMg, perDay) {
  var db = conn.get();
  var med = db.get('SELECT * FROM medications WHERE id = ?', [medicationId]);
  if (!med) { throw errors.validation('Select a valid medication'); }
  var warnings = [], blocking = [];
  var daily = doseMg * perDay;
  if (med.max_daily_mg && daily > med.max_daily_mg) {
    blocking.push('Daily dose ' + daily + ' mg exceeds the maximum of ' + med.max_daily_mg + ' mg for ' + med.name);
  }
  db.all('SELECT substance, allergy_class, severity FROM allergies WHERE patient_id = ? AND active = 1', [patientId]).forEach(function (a) {
    if (med.allergy_class && a.allergy_class && a.allergy_class === med.allergy_class) {
      blocking.push('Patient has a ' + a.severity + ' allergy to ' + a.substance + ' (' + med.allergy_class + ' class)');
    }
  });
  db.all("SELECT m.id AS medication_id, m.name FROM prescriptions r JOIN medications m ON m.id = r.medication_id WHERE r.patient_id = ? AND r.status = 'active'", [patientId]).forEach(function (ap) {
    var lo = Math.min(med.id, ap.medication_id), hi = Math.max(med.id, ap.medication_id);
    var ix = db.get('SELECT severity, note FROM drug_interactions WHERE med_a = ? AND med_b = ?', [lo, hi]);
    if (ix) {
      var msg = ix.severity.toUpperCase() + ': ' + med.name + ' with ' + ap.name + ' - ' + ix.note;
      (ix.severity === 'contraindicated' ? blocking : warnings).push(msg);
    }
  });
  return { medication: med.name, blocking: blocking, warnings: warnings };
}

function prescribe(ctx, input) {
  auth.authorize(ctx, 'rx.write');
  var db = conn.get();
  var patientId = parseInt(input.patientId, 10);
  var encounterId = input.encounterId ? parseInt(input.encounterId, 10) : null;
  if (!db.get('SELECT id FROM patients WHERE id = ?', [patientId])) { throw errors.validation('Select a valid patient'); }
  var dose = v.intInRange(input.doseMg, 1, 100000, 'Dose (mg)');
  var perDay = v.intInRange(input.perDay, 1, 6, 'Doses per day');
  var days = v.intInRange(input.daysSupply, 1, 365, 'Days supply');
  var refills = v.intInRange(input.refills || 0, 0, 12, 'Refills');
  var check = safetyCheck(patientId, parseInt(input.medicationId, 10), dose, perDay);
  if (check.blocking.length) {
    audit.record(ctx.username, 'rx.blocked', 'patient', patientId, 'denied', check.blocking.join('; ').slice(0, 300));
    conn.get().persist();
    throw errors.conflict('Prescription blocked: ' + check.blocking.join(' | '));
  }
  if (check.warnings.length && !(input.overrideReason || '').trim()) {
    throw errors.conflict('Interaction warning requires an override reason: ' + check.warnings.join(' | '));
  }
  return db.transaction(function () {
    var r = db.run('INSERT INTO prescriptions (patient_id, encounter_id, medication_id, dose_mg, per_day, days_supply, refills, override_reason, prescribed_by, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
      [patientId, encounterId, parseInt(input.medicationId, 10), dose, perDay, days, refills, check.warnings.length ? String(input.overrideReason).trim().slice(0, 300) : null, ctx.id, now()]);
    audit.record(ctx.username, 'rx.prescribe', 'prescription', r.lastId, 'success', check.medication + ' ' + dose + 'mg');
    return { id: r.lastId, warnings: check.warnings };
  });
}

function prescriptionPreview(ctx, patientId, medicationId, doseMg, perDay) {
  auth.authorize(ctx, 'rx.write');
  return safetyCheck(parseInt(patientId, 10), parseInt(medicationId, 10), parseInt(doseMg, 10), parseInt(perDay, 10));
}

function listPrescriptions(ctx, patientId) {
  auth.authorize(ctx, 'clinical.read');
  return conn.get().all('SELECT r.id, m.name AS medication, r.dose_mg AS doseMg, r.per_day AS perDay, r.days_supply AS daysSupply, r.refills, r.status, r.override_reason AS overrideReason, r.created_at AS createdAt FROM prescriptions r JOIN medications m ON m.id = r.medication_id WHERE r.patient_id = ? ORDER BY r.id DESC', [patientId]);
}

module.exports = { openEncounter: openEncounter, getEncounter: getEncounter, saveNotes: saveNotes, addDiagnosis: addDiagnosis,
  addProcedure: addProcedure, signEncounter: signEncounter, medications: medications, prescribe: prescribe,
  prescriptionPreview: prescriptionPreview, listPrescriptions: listPrescriptions, safetyCheck: safetyCheck };
