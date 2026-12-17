'use strict';
var h = require('./helper');
var conn = require('../../server/db/connection');
var patients = require('../../server/services/patients');

describe('transactions', function () {
  var env, ctx;
  beforeAll(function () { env = h.freshDb(); ctx = h.ctxFor(env, 'frontdesk.hart'); });
  afterAll(function () { h.cleanup(env.file); });

  it('rolls back every statement when one fails part-way', function () {
    var db = conn.get();
    var before = { p: db.count('patients'), a: db.count('audit_log') };
    db.failAfter = 1; // patient insert succeeds, the next statement throws
    expect(function () { patients.create(ctx, { firstName: 'Rollback', lastName: 'Test', dob: '1990-01-01', sex: 'F' }); }).toThrowError(/Injected failure/);
    expect(db.count('patients')).toBe(before.p);
    expect(db.count('audit_log')).toBe(before.a);
    expect(db.depth).toBe(0);
  });
  it('can run a fresh transaction after a rollback', function () {
    var p = patients.create(ctx, { firstName: 'After', lastName: 'Rollback', dob: '1991-02-03', sex: 'M' });
    expect(p.mrn).toMatch(/^MRN\d+$/);
  });
  it('joins nested transactions to the outer one', function () {
    var db = conn.get();
    var before = db.count('settings');
    expect(function () {
      db.transaction(function () {
        db.run("INSERT INTO settings (key, value) VALUES ('t.one','1')");
        db.transaction(function () { db.run("INSERT INTO settings (key, value) VALUES ('t.two','2')"); });
        throw new Error('outer fails');
      });
    }).toThrowError('outer fails');
    expect(db.count('settings')).toBe(before);
  });
});
