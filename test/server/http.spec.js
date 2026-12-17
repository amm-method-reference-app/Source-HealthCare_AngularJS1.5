'use strict';
// Integration tests: real HTTP against the real Express app on a loopback ephemeral port.
var http = require('http');
var h = require('./helper');
var cfg = require('../../server/config');
var conn = require('../../server/db/connection');
var createApp = require('../../server/app');

describe('HTTP API', function () {
  var env, server, port;
  beforeAll(function (done) {
    env = h.freshDb();
    server = http.createServer(createApp());
    server.listen(0, '127.0.0.1', function () { port = server.address().port; done(); });
  });
  afterAll(function (done) { server.close(function () { h.cleanup(env.file); done(); }); });

  function call(method, path, body, token) {
    return new Promise(function (resolve, reject) {
      var data = body ? JSON.stringify(body) : null;
      var headers = { 'Content-Type': 'application/json' };
      if (token) { headers.Authorization = 'Bearer ' + token; }
      if (data) { headers['Content-Length'] = Buffer.byteLength(data); }
      var req = http.request({ host: '127.0.0.1', port: port, method: method, path: path, headers: headers }, function (res) {
        var chunks = [];
        res.on('data', function (c) { chunks.push(c); });
        res.on('end', function () {
          var text = Buffer.concat(chunks).toString('utf8');
          var json = null; try { json = JSON.parse(text); } catch (e) { /* not json */ }
          resolve({ status: res.statusCode, json: json, text: text, headers: res.headers });
        });
      });
      req.on('error', reject);
      if (data) { req.write(data); }
      req.end();
    });
  }
  // logs in and (if the account must change its password) changes it, returning a working token
  function signIn(user) {
    return call('POST', '/api/login', { username: user, password: env.passwords[user] }).then(function (r) {
      var newPw = 'ChangedPass123';
      return call('POST', '/api/password', { oldPassword: env.passwords[user], newPassword: newPw }, r.json.token).then(function () {
        env.passwords[user] = newPw;
        return call('POST', '/api/login', { username: user, password: newPw });
      }).then(function (r2) { return r2.json.token; });
    });
  }

  it('reports health without authentication', function (done) {
    call('GET', '/api/health').then(function (r) { expect(r.status).toBe(200); expect(r.json.status).toBe('ok'); done(); });
  });
  it('rejects protected routes without a token', function (done) {
    call('GET', '/api/patients').then(function (r) { expect(r.status).toBe(401); expect(r.json.error.code).toBe('UNAUTHORIZED'); done(); });
  });
  it('forces a password change before other calls', function (done) {
    call('POST', '/api/login', { username: 'dr.velasquez', password: env.passwords['dr.velasquez'] }).then(function (r) {
      expect(r.json.mustChange).toBe(true);
      return call('GET', '/api/patients', null, r.json.token);
    }).then(function (r) { expect(r.status).toBe(403); expect(r.json.error.message).toContain('change your password'); done(); });
  });
  it('returns a generic 401 for a bad login and never leaks the hash', function (done) {
    call('POST', '/api/login', { username: 'admin', password: 'wrong' }).then(function (r) {
      expect(r.status).toBe(401);
      expect(r.text).not.toContain('hash');
      done();
    });
  });
  it('sets security headers and does not advertise Express', function (done) {
    call('GET', '/api/health').then(function (r) {
      expect(r.headers['x-content-type-options']).toBe('nosniff');
      expect(r.headers['x-powered-by']).toBeUndefined();
      done();
    });
  });
  it('serves the client shell and the vendored AngularJS file', function (done) {
    call('GET', '/').then(function (r) {
      expect(r.status).toBe(200);
      expect(r.text).toContain('ng-app');
      return call('GET', '/vendor/angular/angular.min.js');
    }).then(function (r) { expect(r.status).toBe(200); expect(r.text).toContain('AngularJS v1.5.8'); done(); });
  });
  it('enforces permissions at the server boundary: billing cannot prescribe, admin cannot read clinical notes', function (done) {
    var billToken, adminToken;
    signIn('billing.mensah').then(function (t) { billToken = t; return signIn('admin'); }).then(function (t) {
      adminToken = t;
      return call('POST', '/api/prescriptions', { patientId: 1, medicationId: 1, doseMg: 10, perDay: 1, daysSupply: 5 }, billToken);
    }).then(function (r) {
      expect(r.status).toBe(403);
      return call('GET', '/api/encounters/1', null, adminToken);
    }).then(function (r) { expect(r.status).toBe(403); done(); });
  });
  it('runs an end-to-end visit: book, check in, open encounter, sign, pay', function (done) {
    var front, doc, bill, patient, appt, enc, inv;
    var when = '2032-06-' + (10 + Math.floor(Math.random() * 15)) + 'T11:00';
    signIn('frontdesk.hart').then(function (t) { front = t; return signIn('dr.rennick'); })
      .then(function (t) { doc = t; return signIn('billing.mensah'); })
      .then(function (t) {
        bill = t;
        return call('POST', '/api/patients', { firstName: 'Http', lastName: 'Flow', dob: '1985-04-04', sex: 'F' }, front);
      }).then(function (r) {
        expect(r.status).toBe(201); patient = r.json;
        return call('POST', '/api/appointments', { patientId: patient.id, providerId: 1, startAt: when, durationMin: 30, type: 'new-patient' }, front);
      }).then(function (r) {
        expect(r.status).toBe(201); appt = r.json.id;
        return call('POST', '/api/appointments/' + appt + '/status', { status: 'checked_in' }, front);
      }).then(function (r) {
        expect(r.status).toBe(200);
        return call('POST', '/api/encounters', { appointmentId: appt }, doc);
      }).then(function (r) {
        expect(r.status).toBe(201); enc = r.json.id;
        return call('GET', '/api/encounters/' + enc, null, doc);
      }).then(function (r) {
        return call('PUT', '/api/encounters/' + enc + '/notes', { assessment: 'Healthy', plan: 'Review in a year', version: r.json.version }, doc);
      }).then(function () { return call('POST', '/api/encounters/' + enc + '/diagnoses', { code: 'Z00.00' }, doc); })
      .then(function (r) {
        expect(r.status).toBe(200);
        return call('POST', '/api/encounters/' + enc + '/procedures', { code: '99395', units: 1 }, doc);
      }).then(function () { return call('POST', '/api/encounters/' + enc + '/sign', {}, doc); })
      .then(function (r) {
        expect(r.status).toBe(200); inv = r.json.invoiceId; expect(inv).toBeTruthy();
        return call('GET', '/api/invoices/' + inv, null, bill);
      }).then(function (r) {
        expect(r.json.totalCents).toBe(14800);
        return call('POST', '/api/payments', { invoiceId: inv, amountCents: r.json.dueCents, method: 'cash' }, bill);
      }).then(function (r) {
        expect(r.status).toBe(201);
        return call('GET', '/api/invoices/' + inv, null, bill);
      }).then(function (r) { expect(r.json.status).toBe('paid'); done(); });
  });
  it('exports a report as CSV and requires the report permission', function (done) {
    var bill;
    signIn('billing.varga').then(function (t) { bill = t; return call('GET', '/api/reports/claims-summary/csv', null, bill); })
      .then(function (r) {
        expect(r.status).toBe(200);
        expect(r.headers['content-type']).toContain('text/csv');
        expect(r.text.split('\r\n')[0]).toBe('Status,Claims,Billed (USD)');
        return call('GET', '/api/reports/patient-register', null, bill);
      }).then(function (r) { expect(r.status).toBe(200); done(); });
  });
  it('returns 404 JSON for unknown API routes and 400 for malformed JSON', function (done) {
    signIn('nurse.ellis').then(function (t) {
      return call('GET', '/api/nothing', null, t).then(function (r) {
        expect(r.status).toBe(404);
        return new Promise(function (resolve) {
          var req = http.request({ host: '127.0.0.1', port: port, method: 'POST', path: '/api/login', headers: { 'Content-Type': 'application/json' } }, function (res) { res.resume(); resolve(res.statusCode); });
          req.write('{bad'); req.end();
        });
      });
    }).then(function (status) { expect(status).toBe(400); done(); });
  });
  it('lets the admin run a job over HTTP and shows it in history', function (done) {
    var t;
    signIn('manager.quinn').then(function (tok) { t = tok; return call('POST', '/api/admin/jobs/overdue-invoices/run', {}, t); })
      .then(function (r) { expect(r.json.status).toBe('success'); return call('GET', '/api/admin/jobs', null, t); })
      .then(function (r) { expect(r.json.runs.length).toBeGreaterThan(0); done(); });
  });
});
