'use strict';
// Invoices, insurance claims, payments with a refund approval rule, and overdue handling.
var conn = require('../db/connection');
var cfg = require('../config');
var errors = require('../lib/errors');
var v = require('../lib/validate');
var money = require('../lib/money');
var auth = require('./auth');
var audit = require('./audit');

function now() { return new Date().toISOString(); }
function addDays(iso, n) { return new Date(new Date(iso + 'T00:00:00Z').getTime() + n * 86400000).toISOString().slice(0, 10); }

function nextNumber(prefix) {
  var n = conn.get().scalar("SELECT COALESCE(MAX(CAST(SUBSTR(number, 5) AS INTEGER)), 0) + 1 FROM invoices");
  return prefix + String(n).padStart(6, '0');
}

// Called from clinical.signEncounter inside its transaction. Creates invoice, lines and the claim.
function createInvoiceForEncounter(ctx, enc, lines) {
  var db = conn.get();
  var total = lines.reduce(function (s, l) { return s + l.fee_cents * l.units; }, 0);
  var today = v.today();
  var inv = db.run('INSERT INTO invoices (number, patient_id, encounter_id, total_cents, issued_date, due_date, created_at) VALUES (?,?,?,?,?,?,?)',
    [nextNumber('INV-'), enc.patient_id, enc.id, total, today, addDays(today, cfg.invoiceDueDays), now()]);
  lines.forEach(function (l) {
    db.run('INSERT INTO invoice_lines (invoice_id, cpt_code, description, units, amount_cents) VALUES (?,?,?,?,?)',
      [inv.lastId, l.cpt_code, l.description, l.units, l.fee_cents * l.units]);
  });
  var cov = db.get("SELECT c.plan_id, c.member_id, p.copay_cents, p.coinsurance_pct FROM patient_coverage c JOIN insurance_plans p ON p.id = c.plan_id WHERE c.patient_id = ? AND c.active = 1 ORDER BY c.effective_date DESC LIMIT 1", [enc.patient_id]);
  if (cov) {
    // Insurer pays allowed amount minus patient share; patient share = copay + coinsurance on the remainder.
    var patientShare = Math.min(total, cov.copay_cents + money.percentOf(Math.max(total - cov.copay_cents, 0), cov.coinsurance_pct));
    var insurance = total - patientShare;
    db.run('UPDATE invoices SET insurance_cents = ? WHERE id = ?', [insurance, inv.lastId]);
    db.run('INSERT INTO insurance_claims (claim_number, invoice_id, patient_id, plan_id, billed_cents, submitted_at) VALUES (?,?,?,?,?,?)',
      ['CLM-' + inv.lastId, inv.lastId, enc.patient_id, cov.plan_id, total, now()]);
  }
  audit.record(ctx.username, 'invoice.create', 'invoice', inv.lastId, 'success', total + ' cents');
  return inv.lastId;
}

function patientDue(inv) {
  return inv.total_cents - inv.insurance_cents - inv.adjustment_cents - inv.paid_cents;
}

function listInvoices(ctx, q) {
  auth.authorize(ctx, 'billing.read');
  q = q || {};
  var where = [], params = [];
  if (q.patientId) { where.push('i.patient_id = ?'); params.push(parseInt(q.patientId, 10)); }
  if (q.status) { where.push('i.status = ?'); params.push(v.oneOf(q.status, ['open', 'paid', 'overdue', 'void'], 'Status')); }
  var rows = conn.get().all('SELECT i.*, p.last_name || \', \' || p.first_name AS patient FROM invoices i JOIN patients p ON p.id = i.patient_id' +
    (where.length ? ' WHERE ' + where.join(' AND ') : '') + ' ORDER BY i.id DESC LIMIT ?', params.concat([cfg.searchLimit]));
  return rows.map(function (r) {
    return { id: r.id, number: r.number, patient: r.patient, totalCents: r.total_cents, insuranceCents: r.insurance_cents,
      paidCents: r.paid_cents, dueCents: patientDue(r), status: r.status, dueDate: r.due_date };
  });
}

function getInvoice(ctx, id) {
  auth.authorize(ctx, 'billing.read');
  var db = conn.get();
  var r = db.get('SELECT i.*, p.last_name || \', \' || p.first_name AS patient FROM invoices i JOIN patients p ON p.id = i.patient_id WHERE i.id = ?', [id]);
  if (!r) { throw errors.notFound('Invoice'); }
  return {
    id: r.id, number: r.number, patient: r.patient, patientId: r.patient_id, status: r.status,
    totalCents: r.total_cents, insuranceCents: r.insurance_cents, adjustmentCents: r.adjustment_cents,
    paidCents: r.paid_cents, dueCents: patientDue(r), issuedDate: r.issued_date, dueDate: r.due_date,
    lines: db.all('SELECT cpt_code AS code, description, units, amount_cents AS amountCents FROM invoice_lines WHERE invoice_id = ?', [id]),
    payments: db.all('SELECT id, kind, amount_cents AS amountCents, method, status, reference, created_at AS createdAt FROM payments WHERE invoice_id = ? ORDER BY id', [id]),
    claims: db.all('SELECT claim_number AS claimNumber, status, billed_cents AS billedCents, paid_cents AS paidCents FROM insurance_claims WHERE invoice_id = ?', [id])
  };
}

// Records a payment or refund. Refunds at or above the configured threshold wait for billing.refund approval.
function recordPayment(ctx, input) {
  auth.authorize(ctx, 'billing.write');
  var db = conn.get();
  var inv = db.get('SELECT * FROM invoices WHERE id = ?', [input.invoiceId]);
  if (!inv) { throw errors.notFound('Invoice'); }
  if (inv.status === 'void') { throw errors.conflict('Invoice is void'); }
  var amount = money.positiveCents(input.amountCents, 'Amount');
  var kind = v.oneOf(input.kind || 'payment', ['payment', 'refund'], 'Kind');
  var method = v.oneOf(input.method, ['cash', 'card', 'check'], 'Method');
  var reference = input.reference ? v.maxLen(String(input.reference).trim(), 40, 'Reference') : null;
  return db.transaction(function () {
    var due = patientDue(inv);
    if (kind === 'payment') {
      if (amount > due) { throw errors.validation('Payment exceeds the balance due of ' + money.format(due)); }
      db.run('UPDATE invoices SET paid_cents = paid_cents + ?, status = CASE WHEN paid_cents + ? >= total_cents - insurance_cents - adjustment_cents THEN \'paid\' ELSE status END WHERE id = ?',
        [amount, amount, inv.id]);
      var pay = db.run("INSERT INTO payments (invoice_id, kind, amount_cents, method, reference, status, created_by, approved_by, created_at) VALUES (?,?,?,?,?,'posted',?,?,?)",
        [inv.id, 'payment', amount, method, reference, ctx.id, ctx.id, now()]);
      audit.record(ctx.username, 'payment.post', 'invoice', inv.id, 'success', money.format(amount));
      return { paymentId: pay.lastId, status: 'posted' };
    }
    // refund
    if (amount > inv.paid_cents) { throw errors.validation('Refund exceeds the amount paid (' + money.format(inv.paid_cents) + ')'); }
    var needsApproval = amount >= cfg.refundApprovalThresholdCents;
    if (needsApproval) {
      var r = db.run("INSERT INTO payments (invoice_id, kind, amount_cents, method, reference, status, created_by, created_at) VALUES (?,?,?,?,?,'pending_approval',?,?)",
        [inv.id, 'refund', amount, method, reference, ctx.id, now()]);
      audit.record(ctx.username, 'refund.request', 'invoice', inv.id, 'success', money.format(amount));
      return { paymentId: r.lastId, status: 'pending_approval' };
    }
    db.run('UPDATE invoices SET paid_cents = paid_cents - ?, status = CASE WHEN status = \'paid\' THEN \'open\' ELSE status END WHERE id = ?', [amount, inv.id]);
    var pr = db.run("INSERT INTO payments (invoice_id, kind, amount_cents, method, reference, status, created_by, approved_by, created_at) VALUES (?,?,?,?,?,'posted',?,?,?)",
      [inv.id, 'refund', amount, method, reference, ctx.id, ctx.id, now()]);
    audit.record(ctx.username, 'refund.post', 'invoice', inv.id, 'success', money.format(amount));
    return { paymentId: pr.lastId, status: 'posted' };
  });
}

function approveRefund(ctx, paymentId, approve) {
  auth.authorize(ctx, 'billing.refund');
  var db = conn.get();
  var p = db.get("SELECT * FROM payments WHERE id = ? AND kind = 'refund' AND status = 'pending_approval'", [paymentId]);
  if (!p) { throw errors.notFound('Pending refund'); }
  if (p.created_by === ctx.id) { throw errors.forbidden('A refund must be approved by a different user'); }
  return db.transaction(function () {
    if (!approve) {
      db.run("UPDATE payments SET status = 'rejected', approved_by = ? WHERE id = ?", [ctx.id, paymentId]);
      audit.record(ctx.username, 'refund.reject', 'payment', paymentId, 'success');
      return { status: 'rejected' };
    }
    var inv = db.get('SELECT * FROM invoices WHERE id = ?', [p.invoice_id]);
    if (p.amount_cents > inv.paid_cents) { throw errors.validation('Refund exceeds the amount paid'); }
    db.run('UPDATE invoices SET paid_cents = paid_cents - ?, status = CASE WHEN status = \'paid\' THEN \'open\' ELSE status END WHERE id = ?', [p.amount_cents, inv.id]);
    db.run("UPDATE payments SET status = 'posted', approved_by = ? WHERE id = ?", [ctx.id, paymentId]);
    audit.record(ctx.username, 'refund.approve', 'payment', paymentId, 'success', money.format(p.amount_cents));
    return { status: 'posted' };
  });
}

function pendingRefunds(ctx) {
  auth.authorize(ctx, 'billing.refund');
  return conn.get().all("SELECT p.id, p.invoice_id AS invoiceId, i.number, p.amount_cents AS amountCents, p.created_by AS createdBy, u.username AS requestedBy FROM payments p JOIN invoices i ON i.id = p.invoice_id JOIN users u ON u.id = p.created_by WHERE p.status = 'pending_approval' ORDER BY p.id");
}

// Used by the overdue job. Marks open invoices past due as overdue; returns the count changed.
function markOverdue(today) {
  var db = conn.get();
  var r = db.run("UPDATE invoices SET status = 'overdue' WHERE status = 'open' AND due_date < ? AND paid_cents < total_cents - insurance_cents - adjustment_cents", [today]);
  return r.changes;
}

module.exports = { createInvoiceForEncounter: createInvoiceForEncounter, listInvoices: listInvoices, getInvoice: getInvoice,
  recordPayment: recordPayment, approveRefund: approveRefund, pendingRefunds: pendingRefunds, markOverdue: markOverdue, patientDue: patientDue };
