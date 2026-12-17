'use strict';
// Scheduling with overlap prevention and a strict status machine.
var conn = require('../db/connection');
var errors = require('../lib/errors');
var v = require('../lib/validate');
var auth = require('./auth');
var audit = require('./audit');

var TYPES = ['new-patient', 'follow-up', 'procedure', 'telehealth'];
var TRANSITIONS = {
  scheduled: ['checked_in', 'cancelled', 'no_show'],
  checked_in: ['completed', 'cancelled'],
  completed: [], cancelled: [], no_show: []
};

function endOf(startAt, minutes) {
  return new Date(new Date(startAt + ':00Z').getTime() + minutes * 60000).toISOString().slice(0, 16);
}

function overlapping(providerId, startAt, minutes, excludeId) {
  var end = endOf(startAt, minutes);
  var rows = conn.get().all("SELECT id, start_at, duration_min FROM appointments WHERE provider_id = ? AND status IN ('scheduled','checked_in') AND start_at < ? AND id <> ?",
    [providerId, end, excludeId || 0]);
  return rows.filter(function (r) { return endOf(r.start_at, r.duration_min) > startAt; });
}

function schedule(ctx, input) {
  auth.authorize(ctx, 'appointment.write');
  var db = conn.get();
  var startAt = v.isoDateTime(input.startAt, 'Start time');
  var minutes = v.intInRange(input.durationMin, 5, 240, 'Duration');
  var type = v.oneOf(input.type, TYPES, 'Type');
  if (startAt < new Date().toISOString().slice(0, 16)) { throw errors.validation('Appointments cannot be scheduled in the past'); }
  var hour = parseInt(startAt.slice(11, 13), 10);
  if (hour < 7 || hour >= 19) { throw errors.validation('Appointments must start between 07:00 and 19:00'); }
  var patient = db.get("SELECT id, status FROM patients WHERE id = ?", [input.patientId]);
  if (!patient) { throw errors.validation('Select a valid patient'); }
  if (patient.status !== 'active') { throw errors.validation('Patient is not active'); }
  var provider = db.get('SELECT id, active FROM providers WHERE id = ?', [input.providerId]);
  if (!provider || !provider.active) { throw errors.validation('Select an active provider'); }
  return db.transaction(function () {
    if (overlapping(provider.id, startAt, minutes).length) { throw errors.conflict('The provider already has an appointment at that time'); }
    var r = db.run('INSERT INTO appointments (patient_id, provider_id, start_at, duration_min, type, reason, created_by, created_at) VALUES (?,?,?,?,?,?,?,?)',
      [patient.id, provider.id, startAt, minutes, type, input.reason || null, ctx.id, audit.now()]);
    audit.record(ctx.username, 'appointment.schedule', 'appointment', r.lastId, 'success', startAt);
    return { id: r.lastId };
  });
}

function reschedule(ctx, id, input) {
  auth.authorize(ctx, 'appointment.write');
  var db = conn.get();
  var a = db.get('SELECT * FROM appointments WHERE id = ?', [id]);
  if (!a) { throw errors.notFound('Appointment'); }
  if (a.status !== 'scheduled') { throw errors.conflict('Only scheduled appointments can be moved'); }
  var startAt = v.isoDateTime(input.startAt, 'Start time');
  var minutes = input.durationMin ? v.intInRange(input.durationMin, 5, 240, 'Duration') : a.duration_min;
  if (startAt < new Date().toISOString().slice(0, 16)) { throw errors.validation('Appointments cannot be moved into the past'); }
  return db.transaction(function () {
    if (overlapping(a.provider_id, startAt, minutes, id).length) { throw errors.conflict('The provider already has an appointment at that time'); }
    db.run('UPDATE appointments SET start_at = ?, duration_min = ?, reminder_sent = 0 WHERE id = ?', [startAt, minutes, id]);
    audit.record(ctx.username, 'appointment.reschedule', 'appointment', id, 'success', startAt);
    return { id: id };
  });
}

function changeStatus(ctx, id, status, reason) {
  auth.authorize(ctx, 'appointment.write');
  var db = conn.get();
  var a = db.get('SELECT * FROM appointments WHERE id = ?', [id]);
  if (!a) { throw errors.notFound('Appointment'); }
  if (TRANSITIONS[a.status].indexOf(status) < 0) { throw errors.conflict('Cannot change appointment from ' + a.status + ' to ' + status); }
  if (status === 'cancelled' && !reason) { throw errors.validation('A cancellation reason is required'); }
  db.transaction(function () {
    db.run('UPDATE appointments SET status = ?, cancel_reason = ? WHERE id = ?', [status, reason || null, id]);
    audit.record(ctx.username, 'appointment.' + status, 'appointment', id, 'success', reason);
  });
  return { id: id, status: status };
}

function list(ctx, q) {
  auth.authorize(ctx, 'appointment.read');
  q = q || {};
  var where = [], params = [];
  if (q.date) { where.push('SUBSTR(a.start_at,1,10) = ?'); params.push(v.isoDate(q.date, 'Date')); }
  if (q.providerId) { where.push('a.provider_id = ?'); params.push(parseInt(q.providerId, 10)); }
  if (q.patientId) { where.push('a.patient_id = ?'); params.push(parseInt(q.patientId, 10)); }
  if (q.status) { where.push('a.status = ?'); params.push(q.status); }
  var items = conn.get().all("SELECT a.id, a.start_at AS startAt, a.duration_min AS durationMin, a.type, a.status, a.reason, a.patient_id AS patientId, p.last_name || ', ' || p.first_name AS patient, p.mrn, pr.name AS provider, a.provider_id AS providerId FROM appointments a JOIN patients p ON p.id = a.patient_id JOIN providers pr ON pr.id = a.provider_id" +
    (where.length ? ' WHERE ' + where.join(' AND ') : '') + ' ORDER BY a.start_at LIMIT 200', params);
  return { items: items };
}

function providers(ctx) {
  auth.authorize(ctx, 'appointment.read');
  return conn.get().all('SELECT id, name, specialty, npi FROM providers WHERE active = 1 ORDER BY name');
}

module.exports = { schedule: schedule, reschedule: reschedule, changeStatus: changeStatus, list: list, providers: providers,
  TRANSITIONS: TRANSITIONS, overlapping: overlapping };
