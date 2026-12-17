'use strict';
var h = require('./helper');
var conn = require('../../server/db/connection');
var patients = require('../../server/services/patients');
var appts = require('../../server/services/appointments');
var clinical = require('../../server/services/clinical');
var billing = require('../../server/services/billing');
var labs = require('../../server/services/labs');
var workflow = require('../../server/services/workflow');
var csv = require('../../server/lib/csv');
var money = require('../../server/lib/money');

describe('patients', function () {
  var env, front, billingUser;
  beforeAll(function () { env = h.freshDb(); front = h.ctxFor(env, 'frontdesk.hart'); billingUser = h.ctxFor(env, 'billing.mensah'); });
  afterAll(function () { h.cleanup(env.file); });
  var base = { firstName: 'Test', lastName: 'Person', dob: '1980-05-06', sex: 'F', phone: '555-010-2000', email: 't@example.test' };

  it('creates a patient with a new MRN and an audit entry', function () {
    var p = patients.create(front, base);
    expect(p.mrn).toMatch(/^MRN/);
    expect(conn.get().scalar("SELECT COUNT(*) FROM audit_log WHERE action = 'patient.create' AND detail = ?", [p.mrn])).toBe(1);
  });
  it('blocks a duplicate (same name and DOB) unless confirmed', function () {
    h.expectError(function () { patients.create(front, base); }, 409, 'duplicate');
    expect(patients.create(front, base, { allowDuplicate: true }).id).toBeTruthy();
  });
  it('validates input', function () {
    h.expectError(function () { patients.create(front, { firstName: '', lastName: 'X', dob: '1980-01-01', sex: 'F' }); }, 400);
    h.expectError(function () { patients.create(front, { firstName: 'A', lastName: 'B', dob: '2999-01-01', sex: 'F' }); }, 400, 'future');
    h.expectError(function () { patients.create(front, { firstName: 'A', lastName: 'B', dob: '1999-13-45', sex: 'F' }); }, 400);
    h.expectError(function () { patients.create(front, { firstName: 'A', lastName: 'B', dob: '1999-01-01', sex: 'Q' }); }, 400);
  });
  it('denies billing staff from creating patients', function () {
    h.expectError(function () { patients.create(billingUser, { firstName: 'A', lastName: 'B', dob: '1999-01-01', sex: 'F' }); }, 403);
  });
  it('bounds search results and flags truncation', function () {
    var r = patients.search(front, { limit: 1000 });
    expect(r.items.length).toBeLessThan(51);
    expect(r.truncated).toBe(true);
    expect(patients.search(front, { name: 'zzzzqq' }).items.length).toBe(0);
  });
  it('uses optimistic concurrency on update', function () {
    var p = patients.create(front, { firstName: 'Conc', lastName: 'Urrent', dob: '1970-01-01', sex: 'M' });
    var edit = { firstName: 'Conc', lastName: 'Urrent2', dob: '1970-01-01', sex: 'M', version: p.version };
    expect(patients.update(front, p.id, edit).lastName).toBe('Urrent2');
    h.expectError(function () { patients.update(front, p.id, edit); }, 409, 'changed by another');
  });
});

describe('appointments', function () {
  var env, front, pid, prov;
  var T = '2031-03-04T10:00';
  beforeAll(function () {
    env = h.freshDb(); front = h.ctxFor(env, 'frontdesk.hart');
    pid = conn.get().scalar("SELECT id FROM patients WHERE status = 'active' LIMIT 1");
    prov = conn.get().scalar('SELECT id FROM providers WHERE active = 1 LIMIT 1');
    conn.get().run("DELETE FROM appointments WHERE start_at >= '2031-01-01'");
  });
  afterAll(function () { h.cleanup(env.file); });
  function book(at, mins) { return appts.schedule(front, { patientId: pid, providerId: prov, startAt: at, durationMin: mins || 30, type: 'follow-up' }); }

  it('schedules and rejects overlapping bookings for the same provider', function () {
    var a = book(T, 30);
    expect(a.id).toBeTruthy();
    h.expectError(function () { book('2031-03-04T10:15', 30); }, 409, 'already has an appointment');
    expect(book('2031-03-04T10:30', 30).id).toBeTruthy(); // back-to-back is fine
  });
  it('rejects past times and out-of-hours', function () {
    h.expectError(function () { book('2001-01-01T10:00'); }, 400, 'past');
    h.expectError(function () { book('2031-03-05T05:00'); }, 400, '07:00');
  });
  it('enforces the status machine and requires a cancellation reason', function () {
    var a = book('2031-03-06T09:00');
    h.expectError(function () { appts.changeStatus(front, a.id, 'completed'); }, 409);
    h.expectError(function () { appts.changeStatus(front, a.id, 'cancelled'); }, 400, 'reason');
    expect(appts.changeStatus(front, a.id, 'cancelled', 'Patient called').status).toBe('cancelled');
    h.expectError(function () { appts.changeStatus(front, a.id, 'checked_in'); }, 409);
  });
  it('frees the slot after cancellation and allows rescheduling without self-conflict', function () {
    var a = book('2031-03-07T09:00');
    expect(appts.reschedule(front, a.id, { startAt: '2031-03-07T09:10' }).id).toBe(a.id);
    appts.changeStatus(front, a.id, 'cancelled', 'x');
    expect(book('2031-03-07T09:00').id).toBeTruthy();
  });
});

describe('clinical workflow, prescribing and billing', function () {
  var env, doc, nurse, bill, mgr, pid, medId;
  function med(name) { return conn.get().scalar('SELECT id FROM medications WHERE name = ?', [name]); }
  beforeAll(function () {
    env = h.freshDb();
    doc = h.ctxFor(env, 'dr.rennick'); nurse = h.ctxFor(env, 'nurse.ellis');
    bill = h.ctxFor(env, 'billing.mensah'); mgr = h.ctxFor(env, 'manager.quinn');
    pid = patients.create(h.ctxFor(env, 'frontdesk.hart'), { firstName: 'Clin', lastName: 'Ical', dob: '1975-02-02', sex: 'F' }).id;
  });
  afterAll(function () { h.cleanup(env.file); });

  it('requires assessment, plan and a diagnosis before signing; signing creates an invoice', function () {
    var e = clinical.openEncounter(doc, { patientId: pid });
    h.expectError(function () { clinical.signEncounter(doc, e.id); }, 400, 'Assessment and plan');
    var v = clinical.getEncounter(doc, e.id).version;
    clinical.saveNotes(doc, e.id, { assessment: 'ok', plan: 'rest', version: v });
    h.expectError(function () { clinical.signEncounter(doc, e.id); }, 400, 'diagnosis');
    var icd = conn.get().scalar('SELECT code FROM icd_codes LIMIT 1');
    clinical.addDiagnosis(doc, e.id, icd);
    clinical.addProcedure(doc, e.id, '36415', 2);
    var res = clinical.signEncounter(doc, e.id);
    expect(res.invoiceId).toBeTruthy();
    var inv = billing.getInvoice(bill, res.invoiceId);
    expect(inv.totalCents).toBe(4400);
    expect(inv.lines.length).toBe(1);
    h.expectError(function () { clinical.saveNotes(doc, e.id, { assessment: 'x', version: 99 }); }, 409);
    h.expectError(function () { clinical.signEncounter(doc, e.id); }, 409);
    h.expectError(function () { clinical.openEncounter(h.ctxFor(env, 'billing.mensah'), { patientId: pid }); }, 403);
  });
  it('detects a stale encounter version', function () {
    var e = clinical.openEncounter(doc, { patientId: pid });
    h.expectError(function () { clinical.saveNotes(doc, e.id, { assessment: 'a', version: 42 }); }, 409, 'changed by someone');
  });
  it('blocks prescribing above the maximum daily dose', function () {
    h.expectError(function () { clinical.prescribe(doc, { patientId: pid, medicationId: med('Lisinopril'), doseMg: 50, perDay: 2, daysSupply: 30 }); }, 409, 'exceeds the maximum');
  });
  it('blocks a drug in an allergy class the patient reacts to', function () {
    patients.addAllergy(doc, pid, { substance: 'Penicillin', allergyClass: 'Penicillin', severity: 'severe' });
    h.expectError(function () { clinical.prescribe(doc, { patientId: pid, medicationId: med('Amoxicillin'), doseMg: 500, perDay: 3, daysSupply: 7 }); }, 409, 'allergy');
    expect(conn.get().scalar("SELECT COUNT(*) FROM audit_log WHERE action = 'rx.blocked'")).toBeGreaterThan(0);
  });
  it('requires an override reason for a major interaction, then records it', function () {
    var warf = clinical.prescribe(doc, { patientId: pid, medicationId: med('Warfarin'), doseMg: 5, perDay: 1, daysSupply: 30 });
    expect(warf.id).toBeTruthy();
    var args = { patientId: pid, medicationId: med('Sertraline'), doseMg: 50, perDay: 1, daysSupply: 30 };
    h.expectError(function () { clinical.prescribe(doc, args); }, 409, 'override reason');
    args.overrideReason = 'Benefit outweighs risk; INR monitored weekly';
    var ok = clinical.prescribe(doc, args);
    expect(ok.warnings.length).toBe(1);
    expect(conn.get().scalar('SELECT override_reason FROM prescriptions WHERE id = ?', [ok.id])).toContain('INR');
  });
  it('does not let nurses prescribe', function () {
    h.expectError(function () { clinical.prescribe(nurse, { patientId: pid, medicationId: med('Metformin'), doseMg: 500, perDay: 2, daysSupply: 30 }); }, 403);
  });
  it('rejects overpayment, accepts exact payment and marks the invoice paid', function () {
    var e = clinical.openEncounter(doc, { patientId: pid });
    var v = clinical.getEncounter(doc, e.id).version;
    clinical.saveNotes(doc, e.id, { assessment: 'a', plan: 'p', version: v });
    clinical.addDiagnosis(doc, e.id, conn.get().scalar('SELECT code FROM icd_codes LIMIT 1'));
    clinical.addProcedure(doc, e.id, '93000', 1);
    var invId = clinical.signEncounter(doc, e.id).invoiceId;
    var due = billing.getInvoice(bill, invId).dueCents;
    h.expectError(function () { billing.recordPayment(bill, { invoiceId: invId, amountCents: due + 1, method: 'card' }); }, 400, 'exceeds');
    h.expectError(function () { billing.recordPayment(bill, { invoiceId: invId, amountCents: 10.5, method: 'card' }); }, 400, 'whole number');
    billing.recordPayment(bill, { invoiceId: invId, amountCents: due, method: 'card' });
    var inv = billing.getInvoice(bill, invId);
    expect(inv.status).toBe('paid');
    expect(inv.dueCents).toBe(0);
    this.paidInvoice = invId;
  });
  it('refunds: small posts directly; large needs approval by a different user', function () {
    var inv = conn.get().get("SELECT id, paid_cents FROM invoices WHERE paid_cents >= 1000 AND status = 'paid' LIMIT 1");
    var small = billing.recordPayment(bill, { invoiceId: inv.id, kind: 'refund', amountCents: 500, method: 'cash' });
    expect(small.status).toBe('posted');
    // make a large refund possible
    conn.get().run('UPDATE invoices SET paid_cents = 90000, total_cents = 100000 WHERE id = ?', [inv.id]);
    var big = billing.recordPayment(bill, { invoiceId: inv.id, kind: 'refund', amountCents: 60000, method: 'check' });
    expect(big.status).toBe('pending_approval');
    expect(conn.get().scalar('SELECT paid_cents FROM invoices WHERE id = ?', [inv.id])).toBe(90000);
    h.expectError(function () { billing.approveRefund(bill, big.paymentId, true); }, 403);       // billing clerk lacks permission
    var mgrRequested = billing.recordPayment(mgr, { invoiceId: inv.id, kind: 'refund', amountCents: 55000, method: 'check' });
    h.expectError(function () { billing.approveRefund(mgr, mgrRequested.paymentId, true); }, 403, 'different user'); // same user
    expect(billing.approveRefund(mgr, big.paymentId, true).status).toBe('posted');
    expect(conn.get().scalar('SELECT paid_cents FROM invoices WHERE id = ?', [inv.id])).toBe(30000);
  });
  it('formats and rounds money in integer cents', function () {
    expect(money.format(123456)).toBe('$1,234.56');
    expect(money.format(5)).toBe('$0.05');
    expect(money.percentOf(1001, 20)).toBe(200);
    expect(money.percentOf(1003, 20)).toBe(201);
  });
});

describe('labs', function () {
  var env, nurse, doc, pid;
  beforeAll(function () {
    env = h.freshDb(); nurse = h.ctxFor(env, 'nurse.ellis'); doc = h.ctxFor(env, 'dr.rennick');
    pid = conn.get().scalar('SELECT id FROM patients LIMIT 1');
  });
  afterAll(function () { h.cleanup(env.file); });
  it('flags results against reference and critical ranges', function () {
    var t = { low: 70, high: 99, crit_low: 40, crit_high: 400 };
    expect(labs.flagFor(t, 85)).toBe('normal');
    expect(labs.flagFor(t, 60)).toBe('low');
    expect(labs.flagFor(t, 120)).toBe('high');
    expect(labs.flagFor(t, 30)).toBe('critical-low');
    expect(labs.flagFor(t, 450)).toBe('critical-high');
  });
  it('orders, results once, and reviews via the queue; nurses cannot review', function () {
    var o = labs.order(doc, { patientId: pid, testCode: 'K' });
    h.expectError(function () { labs.enterResult(nurse, o.id, 'abc'); }, 400, 'number');
    expect(labs.enterResult(nurse, o.id, 7.1).flag).toBe('critical-high');
    h.expectError(function () { labs.enterResult(nurse, o.id, 4); }, 409);
    expect(labs.reviewQueue(doc).some(function (r) { return r.id === o.id; })).toBe(true);
    h.expectError(function () { labs.review(nurse, o.id, 'x'); }, 403);
    expect(labs.review(doc, o.id, 'Repeat in 1 week').status).toBe('reviewed');
    expect(labs.reviewQueue(doc).some(function (r) { return r.id === o.id; })).toBe(false);
  });
});

describe('documents, CSV', function () {
  var env, front, pid;
  beforeAll(function () { env = h.freshDb(); front = h.ctxFor(env, 'frontdesk.hart'); pid = conn.get().scalar('SELECT id FROM patients LIMIT 1'); });
  afterAll(function () { h.cleanup(env.file); });
  it('accepts an allowed file and strips path parts from the name', function () {
    var d = workflow.addDocument(front, { patientId: pid, name: '..\\..\\evil/consent form.txt', content: 'hello', category: 'consent' });
    expect(conn.get().scalar('SELECT name FROM documents WHERE id = ?', [d.id])).toBe('consent form.txt');
  });
  it('rejects disallowed types, empty and oversize files', function () {
    h.expectError(function () { workflow.addDocument(front, { patientId: pid, name: 'run.exe', content: 'x', category: 'other' }); }, 400, 'not allowed');
    h.expectError(function () { workflow.addDocument(front, { patientId: pid, name: 'a.txt', content: '', category: 'other' }); }, 400, 'empty');
    h.expectError(function () { workflow.addDocument(front, { patientId: pid, name: 'a.txt', content: new Array(262146).join('x'), category: 'other' }); }, 400, '256 KB');
  });
  it('escapes CSV and neutralises spreadsheet formulas', function () {
    expect(csv.cell('a,b')).toBe('"a,b"');
    expect(csv.cell('say "hi"')).toBe('"say ""hi"""');
    expect(csv.cell('=SUM(A1)')).toBe("'=SUM(A1)");
    expect(csv.cell('-5')).toBe('-5');
    expect(csv.toCsv([{ key: 'n', title: 'Name' }], [{ n: '@cmd' }])).toBe("Name\r\n'@cmd\r\n");
  });
});
