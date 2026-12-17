'use strict';
var h = require('./helper');
var conn = require('../../server/db/connection');
var batch = require('../../server/jobs/batch');

describe('batch jobs', function () {
  var env;
  beforeAll(function () { env = h.freshDb(); });
  afterAll(function () { h.cleanup(env.file); });

  it('records each run in job_runs and the audit log', function () {
    var r = batch.runJob('session-cleanup', 'tester');
    expect(r.status).toBe('success');
    expect(conn.get().scalar('SELECT status FROM job_runs WHERE id = ?', [r.runId])).toBe('success');
    expect(conn.get().scalar("SELECT COUNT(*) FROM audit_log WHERE action = 'job.session-cleanup' AND username = 'tester'")).toBe(1);
  });
  it('marks past-due open invoices overdue, and a rerun changes nothing', function () {
    conn.get().run("INSERT INTO invoices (number, patient_id, total_cents, issued_date, due_date, created_at) VALUES ('INV-T00001', 1, 10000, '2020-01-01', '2020-01-31', 'x')");
    var first = batch.runJob('overdue-invoices', 'tester');
    expect(first.processed).toBeGreaterThan(0);
    expect(conn.get().scalar("SELECT status FROM invoices WHERE number = 'INV-T00001'")).toBe('overdue');
    expect(batch.runJob('overdue-invoices', 'tester').processed).toBe(0);
  });
  it('sends reminders once per appointment', function () {
    var soon = new Date(Date.now() + 6 * 3600000).toISOString().slice(0, 16);
    conn.get().run("INSERT INTO appointments (patient_id, provider_id, start_at, duration_min, type, created_at) VALUES (1, 1, ?, 30, 'follow-up', 'x')", [soon]);
    var n = batch.runJob('appointment-reminders', 'tester').processed;
    expect(n).toBeGreaterThan(0);
    expect(batch.runJob('appointment-reminders', 'tester').processed).toBe(0);
  });
  it('closes missed appointments', function () {
    conn.get().run("INSERT INTO appointments (patient_id, provider_id, start_at, duration_min, type, status, created_at) VALUES (1, 2, '2020-05-05T09:00', 30, 'follow-up', 'scheduled', 'x')");
    expect(batch.runJob('missed-appointments', 'tester').processed).toBeGreaterThan(0);
    expect(conn.get().scalar("SELECT COUNT(*) FROM appointments WHERE status = 'scheduled' AND start_at < '2021-01-01'")).toBe(0);
  });
  it('notifies once about critical unreviewed labs', function () {
    var o = conn.get().run("INSERT INTO lab_orders (patient_id, test_code, ordered_by, ordered_at, status) VALUES (1, 'K', 2, 'x', 'resulted')");
    conn.get().run("INSERT INTO lab_results (order_id, value, flag, resulted_by, resulted_at) VALUES (?, 7.5, 'critical-high', 5, 'x')", [o.lastId]);
    expect(batch.runJob('abnormal-lab-review', 'tester').processed).toBeGreaterThan(0);
    expect(batch.runJob('abnormal-lab-review', 'tester').processed).toBe(0);
  });
  it('records a failed run without crashing the caller', function () {
    var orig = batch.JOBS['session-cleanup'];
    batch.JOBS['session-cleanup'] = function () { throw new Error('boom'); };
    var r = batch.runJob('session-cleanup', 'tester');
    batch.JOBS['session-cleanup'] = orig;
    expect(r.status).toBe('failed');
    expect(conn.get().scalar('SELECT status FROM job_runs WHERE id = ?', [r.runId])).toBe('failed');
    expect(conn.get().count('error_log')).toBeGreaterThan(0);
  });
  it('rejects an unknown job name', function () {
    expect(function () { batch.runJob('nope'); }).toThrowError(/Unknown job/);
  });
});
