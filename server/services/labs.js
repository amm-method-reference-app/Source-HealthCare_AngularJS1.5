'use strict';
// Lab orders, result entry with reference-range flagging, and physician review of abnormal results.
var conn = require('../db/connection');
var errors = require('../lib/errors');
var v = require('../lib/validate');
var auth = require('./auth');
var audit = require('./audit');

function now() { return new Date().toISOString(); }

function flagFor(test, value) {
  if (value <= test.crit_low) { return 'critical-low'; }
  if (value >= test.crit_high) { return 'critical-high'; }
  if (value < test.low) { return 'low'; }
  if (value > test.high) { return 'high'; }
  return 'normal';
}

function order(ctx, input) {
  auth.authorize(ctx, 'lab.order');
  var db = conn.get();
  var patientId = parseInt(input.patientId, 10);
  if (!db.get('SELECT id FROM patients WHERE id = ?', [patientId])) { throw errors.validation('Select a valid patient'); }
  var test = db.get('SELECT code FROM lab_tests WHERE code = ?', [input.testCode]);
  if (!test) { throw errors.validation('Unknown lab test'); }
  return db.transaction(function () {
    var r = db.run('INSERT INTO lab_orders (patient_id, encounter_id, test_code, ordered_by, ordered_at) VALUES (?,?,?,?,?)',
      [patientId, input.encounterId || null, test.code, ctx.id, now()]);
    audit.record(ctx.username, 'lab.order', 'lab_order', r.lastId, 'success', test.code);
    return { id: r.lastId };
  });
}

function enterResult(ctx, orderId, value) {
  auth.authorize(ctx, 'lab.result');
  var db = conn.get();
  var o = db.get('SELECT o.*, t.low, t.high, t.crit_low, t.crit_high, t.name FROM lab_orders o JOIN lab_tests t ON t.code = o.test_code WHERE o.id = ?', [orderId]);
  if (!o) { throw errors.notFound('Lab order'); }
  if (o.status !== 'ordered') { throw errors.conflict('Result already entered for this order'); }
  var num = Number(value);
  if (value === '' || value === null || !isFinite(num)) { throw errors.validation('Result must be a number'); }
  if (num < 0 || num > 100000) { throw errors.validation('Result is outside the plausible range'); }
  var flag = flagFor(o, num);
  return db.transaction(function () {
    db.run('INSERT INTO lab_results (order_id, value, flag, resulted_by, resulted_at) VALUES (?,?,?,?,?)', [orderId, num, flag, ctx.id, now()]);
    db.run("UPDATE lab_orders SET status = 'resulted' WHERE id = ?", [orderId]);
    audit.record(ctx.username, 'lab.result', 'lab_order', orderId, 'success', o.name + ' ' + flag);
    return { flag: flag };
  });
}

function review(ctx, orderId, note) {
  auth.authorize(ctx, 'lab.review');
  var db = conn.get();
  var o = db.get("SELECT * FROM lab_orders WHERE id = ? AND status = 'resulted'", [orderId]);
  if (!o) { throw errors.conflict('Only resulted orders can be reviewed'); }
  return db.transaction(function () {
    db.run('UPDATE lab_results SET reviewed_by = ?, reviewed_at = ?, review_note = ? WHERE order_id = ?', [ctx.id, now(), v.maxLen(note || '', 300, 'Note'), orderId]);
    db.run("UPDATE lab_orders SET status = 'reviewed' WHERE id = ?", [orderId]);
    audit.record(ctx.username, 'lab.review', 'lab_order', orderId, 'success');
    return { status: 'reviewed' };
  });
}

// Queue of results needing review: abnormal flags first, then oldest.
function reviewQueue(ctx) {
  auth.authorize(ctx, 'lab.review');
  return conn.get().all("SELECT o.id, p.mrn, p.last_name || ', ' || p.first_name AS patient, t.name AS test, r.value, t.unit, r.flag, r.resulted_at AS resultedAt FROM lab_orders o JOIN lab_results r ON r.order_id = o.id JOIN lab_tests t ON t.code = o.test_code JOIN patients p ON p.id = o.patient_id WHERE o.status = 'resulted' ORDER BY (r.flag = 'normal') ASC, r.resulted_at ASC LIMIT 100");
}

function forPatient(ctx, patientId) {
  auth.authorize(ctx, 'clinical.read');
  return conn.get().all('SELECT o.id, t.name AS test, o.status, o.ordered_at AS orderedAt, r.value, t.unit, r.flag FROM lab_orders o JOIN lab_tests t ON t.code = o.test_code LEFT JOIN lab_results r ON r.order_id = o.id WHERE o.patient_id = ? ORDER BY o.id DESC', [patientId]);
}

module.exports = { order: order, enterResult: enterResult, review: review, reviewQueue: reviewQueue, forPatient: forPatient, flagFor: flagFor };
