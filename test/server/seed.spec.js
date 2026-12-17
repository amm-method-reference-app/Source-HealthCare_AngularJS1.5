'use strict';
var fs = require('fs');
var h = require('./helper');
var conn = require('../../server/db/connection');
var seed = require('../../server/db/seed');
var Database = require('../../server/db/database');

describe('seeded demo database', function () {
  var env;
  beforeAll(function () { env = h.freshDb(); });
  afterAll(function () { h.cleanup(env.file); });

  it('meets the seed scale targets', function () {
    var c = env.counts;
    expect(c.patients).toBeGreaterThan(100 - 1);
    expect(c.users).toBe(10);
    var tables = ['appointments', 'encounters', 'diagnoses', 'encounter_procedures', 'invoices', 'invoice_lines', 'insurance_claims', 'payments', 'lab_orders', 'lab_results', 'prescriptions', 'allergies', 'documents', 'tasks', 'patient_coverage'];
    var related = 0;
    tables.forEach(function (t) { related += conn.get().count(t); });
    expect(related).toBeGreaterThan(499);
  });
  it('carries the demo marker and passes the foreign-key check', function () {
    expect(conn.get().scalar("SELECT value FROM meta WHERE key = 'marker'")).toBe(seed.MARKER);
    expect(conn.get().all('PRAGMA foreign_key_check').length).toBe(0);
  });
  it('keeps invoice money consistent: paid and insurance never exceed the total', function () {
    var bad = conn.get().all('SELECT id FROM invoices WHERE paid_cents + insurance_cents + adjustment_cents > total_cents');
    expect(bad.length).toBe(0);
  });
  it('refuses to seed over an existing database', function () {
    expect(function () { seed.seedDatabase(env.file); }).toThrowError(/already holds data/);
  });
  it('refuses a file that is not a demo database', function () {
    var other = env.file + '.other';
    var db = new Database(other).open(true);
    db.exec('CREATE TABLE something (x)'); db.persist(); db.close();
    expect(function () { seed.seedDatabase(other); }).toThrowError(/not a CareConnect demo database/);
    fs.unlinkSync(other);
  });
  it('persists across closing and reopening the file', function () {
    var before = conn.get().count('patients');
    conn.get().transaction(function () { conn.get().run("UPDATE settings SET value = 'Persisted' WHERE key = 'clinic.name'"); });
    conn.close(); conn.open(false);
    expect(conn.get().scalar("SELECT value FROM settings WHERE key = 'clinic.name'")).toBe('Persisted');
    expect(conn.get().count('patients')).toBe(before);
  });
  it('enforces CHECK and foreign-key constraints in the database itself', function () {
    expect(function () { conn.get().run("INSERT INTO appointments (patient_id, provider_id, start_at, duration_min, type, created_at) VALUES (99999,1,'2030-01-01T09:00',30,'follow-up','x')"); }).toThrow();
    expect(function () { conn.get().run("INSERT INTO invoices (number, patient_id, total_cents, issued_date, due_date, created_at) VALUES ('X',1,-5,'2030-01-01','2030-02-01','x')"); }).toThrow();
  });
});
