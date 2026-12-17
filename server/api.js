'use strict';
// Express router: JSON API under /api. Authentication is a bearer token; authorisation happens in the services.
var express = require('express');
var conn = require('./db/connection');
var errors = require('./lib/errors');
var log = require('./lib/logger');
var auth = require('./services/auth');
var audit = require('./services/audit');
var patients = require('./services/patients');
var appts = require('./services/appointments');
var clinical = require('./services/clinical');
var labs = require('./services/labs');
var billing = require('./services/billing');
var workflow = require('./services/workflow');
var admin = require('./services/admin');
var batch = require('./jobs/batch');
var cfg = require('./config');

function createApi() {
  var api = express.Router();
  var jsonBody = require('body-parser').json({ limit: '400kb' });
  api.use(jsonBody);

  // wraps a handler: resolves the session, runs it in try/catch, maps AppError to a JSON error
  function route(handler, opts) {
    return function (req, res) {
      var started = Date.now();
      try {
        var ctx = null;
        if (!(opts && opts.public)) {
          var header = req.headers.authorization || '';
          ctx = auth.resolve(header.replace(/^Bearer\s+/i, ''));
          if (ctx.mustChange && !(opts && opts.allowMustChange)) {
            throw errors.forbidden('You must change your password before continuing');
          }
        }
        var out = handler(ctx, req, res);
        if (out !== undefined && !res.headersSent) { res.json(out); }
        log.info(req.method + ' ' + req.originalUrl.split('?')[0], { status: res.statusCode, ms: Date.now() - started });
      } catch (e) {
        var status = e.status || 500;
        if (status >= 500) {
          log.error('request failed', { path: req.originalUrl, error: e.message });
          try { audit.logError('api', e.message); conn.get().persist(); } catch (ignore) { /* ignore */ }
        }
        res.status(status).json({ error: { code: e.code || 'INTERNAL', message: status >= 500 ? 'An internal error occurred' : e.message } });
      }
    };
  }
  var num = function (s) { return parseInt(s, 10); };

  api.get('/health', route(function () {
    return { status: 'ok', time: new Date().toISOString(), database: conn.isOpen() ? 'open' : 'closed' };
  }, { public: true }));
  api.post('/login', route(function (ctx, req) { return auth.login(req.body.username, req.body.password); }, { public: true }));
  api.post('/logout', route(function (ctx) { auth.logout(ctx.token); return { ok: true }; }, { allowMustChange: true }));
  api.get('/me', route(function (ctx) {
    return { id: ctx.id, username: ctx.username, fullName: ctx.fullName, role: ctx.role, mustChange: ctx.mustChange, permissions: auth.permissionsFor(ctx.role) };
  }, { allowMustChange: true }));
  api.post('/password', route(function (ctx, req) { return auth.changePassword(ctx, req.body.oldPassword, req.body.newPassword); }, { allowMustChange: true }));

  // patients
  api.get('/patients', route(function (ctx, req) { return patients.search(ctx, req.query); }));
  api.post('/patients', route(function (ctx, req, res) { res.status(201); return patients.create(ctx, req.body, { allowDuplicate: req.query.confirm === '1' }); }));
  api.get('/patients/:id', route(function (ctx, req) { return patients.get(ctx, num(req.params.id)); }));
  api.put('/patients/:id', route(function (ctx, req) { return patients.update(ctx, num(req.params.id), req.body); }));
  api.get('/patients/:id/timeline', route(function (ctx, req) { return patients.timeline(ctx, num(req.params.id)); }));
  api.post('/patients/:id/allergies', route(function (ctx, req) { return patients.addAllergy(ctx, num(req.params.id), req.body); }));
  api.delete('/allergies/:id', route(function (ctx, req) { return patients.removeAllergy(ctx, num(req.params.id)); }));
  api.post('/patients/:id/coverage', route(function (ctx, req) { return patients.addCoverage(ctx, num(req.params.id), req.body); }));
  api.get('/plans', route(function (ctx) { return patients.listPlans(ctx); }));

  // appointments
  api.get('/providers', route(function (ctx) { return appts.providers(ctx); }));
  api.get('/appointments', route(function (ctx, req) { return appts.list(ctx, req.query); }));
  api.post('/appointments', route(function (ctx, req, res) { res.status(201); return appts.schedule(ctx, req.body); }));
  api.put('/appointments/:id', route(function (ctx, req) { return appts.reschedule(ctx, num(req.params.id), req.body); }));
  api.post('/appointments/:id/status', route(function (ctx, req) { return appts.changeStatus(ctx, num(req.params.id), req.body.status, req.body.reason); }));

  // clinical
  api.post('/encounters', route(function (ctx, req, res) { res.status(201); return clinical.openEncounter(ctx, req.body); }));
  api.get('/encounters/:id', route(function (ctx, req) { return clinical.getEncounter(ctx, num(req.params.id)); }));
  api.put('/encounters/:id/notes', route(function (ctx, req) { return clinical.saveNotes(ctx, num(req.params.id), req.body); }));
  api.post('/encounters/:id/diagnoses', route(function (ctx, req) { return clinical.addDiagnosis(ctx, num(req.params.id), req.body.code); }));
  api.post('/encounters/:id/procedures', route(function (ctx, req) { return clinical.addProcedure(ctx, num(req.params.id), req.body.code, req.body.units); }));
  api.post('/encounters/:id/sign', route(function (ctx, req) { return clinical.signEncounter(ctx, num(req.params.id)); }));
  api.get('/lookups/icd', route(function (ctx) { auth.authorize(ctx, 'clinical.read'); return conn.get().all('SELECT code, description FROM icd_codes ORDER BY code'); }));
  api.get('/lookups/cpt', route(function (ctx) { auth.authorize(ctx, 'clinical.read'); return conn.get().all('SELECT code, description, fee_cents AS feeCents FROM cpt_codes ORDER BY code'); }));
  api.get('/lookups/labs', route(function (ctx) { auth.authorize(ctx, 'clinical.read'); return conn.get().all('SELECT code, name, unit FROM lab_tests ORDER BY name'); }));
  api.get('/medications', route(function (ctx) { return clinical.medications(ctx); }));
  api.get('/prescriptions/check', route(function (ctx, req) { return clinical.prescriptionPreview(ctx, req.query.patientId, req.query.medicationId, req.query.doseMg, req.query.perDay); }));
  api.post('/prescriptions', route(function (ctx, req, res) { res.status(201); return clinical.prescribe(ctx, req.body); }));
  api.get('/patients/:id/prescriptions', route(function (ctx, req) { return clinical.listPrescriptions(ctx, num(req.params.id)); }));

  // labs
  api.post('/labs/orders', route(function (ctx, req, res) { res.status(201); return labs.order(ctx, req.body); }));
  api.post('/labs/orders/:id/result', route(function (ctx, req) { return labs.enterResult(ctx, num(req.params.id), req.body.value); }));
  api.post('/labs/orders/:id/review', route(function (ctx, req) { return labs.review(ctx, num(req.params.id), req.body.note); }));
  api.get('/labs/queue', route(function (ctx) { return labs.reviewQueue(ctx); }));
  api.get('/patients/:id/labs', route(function (ctx, req) { return labs.forPatient(ctx, num(req.params.id)); }));

  // billing
  api.get('/invoices', route(function (ctx, req) { return billing.listInvoices(ctx, req.query); }));
  api.get('/invoices/:id', route(function (ctx, req) { return billing.getInvoice(ctx, num(req.params.id)); }));
  api.post('/payments', route(function (ctx, req, res) { res.status(201); return billing.recordPayment(ctx, req.body); }));
  api.get('/refunds/pending', route(function (ctx) { return billing.pendingRefunds(ctx); }));
  api.post('/refunds/:id/decision', route(function (ctx, req) { return billing.approveRefund(ctx, num(req.params.id), !!req.body.approve); }));

  // documents, tasks, notifications
  api.get('/patients/:id/documents', route(function (ctx, req) { return workflow.listDocuments(ctx, num(req.params.id)); }));
  api.post('/documents', route(function (ctx, req, res) { res.status(201); return workflow.addDocument(ctx, req.body); }));
  api.get('/documents/:id', route(function (ctx, req) { return workflow.getDocument(ctx, num(req.params.id)); }));
  api.get('/tasks', route(function (ctx) { return workflow.myTasks(ctx); }));
  api.post('/tasks', route(function (ctx, req, res) { res.status(201); return workflow.createTask(ctx, req.body); }));
  api.post('/tasks/:id/complete', route(function (ctx, req) { return workflow.completeTask(ctx, num(req.params.id)); }));
  api.get('/notifications', route(function (ctx) { return workflow.myNotifications(ctx); }));
  api.post('/notifications/:id/read', route(function (ctx, req) { return workflow.markNotificationRead(ctx, num(req.params.id)); }));
  api.get('/users/lookup', route(function (ctx) { return conn.get().all('SELECT id, full_name AS fullName, role FROM users WHERE active = 1 ORDER BY full_name'); }));

  // reports
  api.get('/reports', route(function (ctx) { return admin.reportList(ctx); }));
  api.get('/reports/:id', route(function (ctx, req) { return admin.runReport(ctx, req.params.id, req.query); }));
  api.get('/reports/:id/csv', route(function (ctx, req, res) {
    var body = admin.reportCsv(ctx, req.params.id, req.query);
    res.set('Content-Type', 'text/csv; charset=utf-8').set('Content-Disposition', 'attachment; filename="' + req.params.id.replace(/[^a-z-]/g, '') + '.csv"').send(body);
  }));

  // administration
  api.get('/admin/users', route(function (ctx) { return admin.listUsers(ctx); }));
  api.post('/admin/users', route(function (ctx, req, res) { res.status(201); return admin.createUser(ctx, req.body); }));
  api.post('/admin/users/:id/active', route(function (ctx, req) { return admin.setUserActive(ctx, num(req.params.id), !!req.body.active); }));
  api.post('/admin/users/:id/unlock', route(function (ctx, req) { return admin.unlockUser(ctx, num(req.params.id)); }));
  api.get('/admin/roles', route(function (ctx) { return admin.listRoles(ctx); }));
  api.get('/admin/settings', route(function (ctx) { return admin.getSettings(ctx); }));
  api.put('/admin/settings/:key', route(function (ctx, req) { return admin.setSetting(ctx, req.params.key, req.body.value); }));
  api.get('/admin/audit', route(function (ctx, req) { return admin.searchAudit(ctx, req.query); }));
  api.get('/admin/errors', route(function (ctx) { return admin.recentErrors(ctx); }));
  api.get('/admin/jobs', route(function (ctx) { auth.authorize(ctx, 'audit.read'); return { runs: admin.jobHistory(ctx), available: Object.keys(batch.JOBS), schedules: cfg.jobSchedules }; }));
  api.post('/admin/jobs/:name/run', route(function (ctx, req) {
    auth.authorize(ctx, 'job.run');
    if (!batch.JOBS[req.params.name]) { throw errors.notFound('Job'); }
    return batch.runJob(req.params.name, ctx.username);
  }));
  api.get('/dashboard', route(function (ctx) {
    var db = conn.get();
    var today = new Date().toISOString().slice(0, 10);
    var out = { user: ctx.fullName, role: ctx.role, today: today, database: 'connected' };
    var perms = auth.permissionsFor(ctx.role);
    if (perms.indexOf('appointment.read') >= 0) {
      out.appointmentsToday = db.scalar("SELECT COUNT(*) FROM appointments WHERE SUBSTR(start_at,1,10) = ? AND status IN ('scheduled','checked_in')", [today]);
    }
    if (perms.indexOf('patient.read') >= 0) { out.patients = db.scalar("SELECT COUNT(*) FROM patients WHERE status = 'active'"); }
    if (perms.indexOf('lab.review') >= 0) { out.labsToReview = db.scalar("SELECT COUNT(*) FROM lab_orders WHERE status = 'resulted'"); }
    if (perms.indexOf('billing.read') >= 0) { out.overdueInvoices = db.scalar("SELECT COUNT(*) FROM invoices WHERE status = 'overdue'"); }
    out.openTasks = db.scalar("SELECT COUNT(*) FROM tasks WHERE assigned_to = ? AND status = 'open'", [ctx.id]);
    out.unreadNotifications = db.scalar('SELECT COUNT(*) FROM notifications WHERE user_id = ? AND is_read = 0', [ctx.id]);
    return out;
  }));

  // body-parser failures (malformed JSON, oversize body) come here; never leak a stack trace
  api.use(function (err, req, res, next) { // eslint-disable-line no-unused-vars
    var status = err.status && err.status < 500 ? err.status : 400;
    res.status(status).json({ error: { code: 'BAD_REQUEST', message: status === 413 ? 'Request body is too large' : 'Malformed request body' } });
  });
  api.use(function (req, res) { res.status(404).json({ error: { code: 'NOT_FOUND', message: 'No such API route' } }); });
  return api;
}

module.exports = createApi;
