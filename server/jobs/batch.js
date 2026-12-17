'use strict';
// Repeatable batch jobs. Each run is recorded in job_runs. Jobs are idempotent: rerunning them changes nothing new.
var conn = require('../db/connection');
var cfg = require('../config');
var log = require('../lib/logger');
var audit = require('../services/audit');
var billing = require('../services/billing');
var auth = require('../services/auth');
var v = require('../lib/validate');

function now() { return new Date().toISOString(); }

function notify(userId, kind, message) {
  conn.get().run('INSERT INTO notifications (user_id, kind, message, created_at) VALUES (?,?,?,?)', [userId, kind, message, now()]);
}

// Reminder for appointments starting within reminderHoursAhead that have not been reminded yet.
function appointmentReminders() {
  var db = conn.get();
  var horizon = new Date(Date.now() + cfg.reminderHoursAhead * 3600000).toISOString().slice(0, 16);
  var nowMin = now().slice(0, 16);
  var rows = db.all("SELECT a.id, a.start_at, a.provider_id, p.last_name || ', ' || p.first_name AS patient, pr.name AS provider FROM appointments a JOIN patients p ON p.id = a.patient_id JOIN providers pr ON pr.id = a.provider_id WHERE a.status = 'scheduled' AND a.reminder_sent = 0 AND a.start_at >= ? AND a.start_at <= ?", [nowMin, horizon]);
  var frontdesk = db.all("SELECT id FROM users WHERE role = 'frontdesk' AND active = 1");
  rows.forEach(function (r) {
    db.run('UPDATE appointments SET reminder_sent = 1 WHERE id = ?', [r.id]);
    frontdesk.forEach(function (u) { notify(u.id, 'reminder', 'Reminder: ' + r.patient + ' with ' + r.provider + ' at ' + r.start_at.replace('T', ' ')); });
  });
  return rows.length;
}

// Marks appointments still "scheduled" in the past as no-show.
function closeMissedAppointments() {
  var r = conn.get().run("UPDATE appointments SET status = 'no_show' WHERE status = 'scheduled' AND start_at < ?", [now().slice(0, 16)]);
  return r.changes;
}

// Lab results with critical flags that are still unreviewed get a task-style notification to physicians.
function abnormalLabReview() {
  var db = conn.get();
  var rows = db.all("SELECT o.id, t.name, p.mrn, o.ordered_by FROM lab_orders o JOIN lab_results r ON r.order_id = o.id JOIN lab_tests t ON t.code = o.test_code JOIN patients p ON p.id = o.patient_id WHERE o.status = 'resulted' AND r.flag LIKE 'critical%' AND NOT EXISTS (SELECT 1 FROM notifications n WHERE n.kind = 'critical-lab' AND n.message LIKE '%#' || o.id || ' %')");
  rows.forEach(function (r) { notify(r.ordered_by, 'critical-lab', 'Critical result for ' + r.mrn + ' ' + r.name + ' #' + r.id + ' needs review'); });
  return rows.length;
}

function overdueInvoices() {
  var today = v.today();
  return billing.markOverdue(today);
}

function sessionCleanup() { return auth.purgeExpiredSessions(); }

var JOBS = {
  'appointment-reminders': appointmentReminders,
  'missed-appointments': closeMissedAppointments,
  'abnormal-lab-review': abnormalLabReview,
  'overdue-invoices': overdueInvoices,
  'session-cleanup': sessionCleanup
};

// Runs one job, records it in job_runs and in the audit log, and returns the outcome.
function runJob(name, runBy) {
  var fn = JOBS[name];
  if (!fn) { throw new Error('Unknown job: ' + name); }
  var db = conn.get();
  var started = now();
  var runId = db.run("INSERT INTO job_runs (job, started_at, status, run_by) VALUES (?,?,'running',?)", [name, started, runBy || 'scheduler']).lastId;
  try {
    var processed = db.transaction(function () { return fn(); });
    db.run("UPDATE job_runs SET status = 'success', finished_at = ?, processed = ?, message = ? WHERE id = ?",
      [now(), processed, 'ok', runId]);
    audit.record(runBy || 'scheduler', 'job.' + name, 'job', runId, 'success', 'processed ' + processed);
    db.persist();
    log.info('job finished', { job: name, processed: processed });
    return { job: name, status: 'success', processed: processed, runId: runId };
  } catch (e) {
    db.run("UPDATE job_runs SET status = 'failed', finished_at = ?, message = ? WHERE id = ?", [now(), String(e.message).slice(0, 300), runId]);
    audit.record(runBy || 'scheduler', 'job.' + name, 'job', runId, 'failure', e.message);
    audit.logError('job:' + name, e.message);
    db.persist();
    log.error('job failed', { job: name, error: e.message });
    return { job: name, status: 'failed', processed: 0, runId: runId, message: e.message };
  }
}

// Runs every job whose schedule is due. Schedules: "hourly" or "daily HH:MM" (checked once per minute).
var lastRun = {};
function tick(date) {
  var d = date || new Date();
  var hh = ('0' + d.getHours()).slice(-2), mm = ('0' + d.getMinutes()).slice(-2);
  Object.keys(cfg.jobSchedules).forEach(function (name) {
    if (!JOBS[name]) { return; }
    var sched = cfg.jobSchedules[name];
    var due = sched === 'hourly' ? mm === '00' : sched === 'daily ' + hh + ':' + mm;
    var key = name + d.toISOString().slice(0, 13);
    if (due && !lastRun[key]) { lastRun[key] = true; runJob(name, 'scheduler'); }
  });
}

module.exports = { JOBS: JOBS, runJob: runJob, tick: tick };
