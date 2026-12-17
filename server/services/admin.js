'use strict';
// Users, roles, configuration settings, audit search, job history, and reports (CSV-exportable).
var conn = require('../db/connection');
var cfg = require('../config');
var errors = require('../lib/errors');
var v = require('../lib/validate');
var csv = require('../lib/csv');
var security = require('../lib/security');
var auth = require('./auth');
var audit = require('./audit');

function now() { return new Date().toISOString(); }

function listUsers(ctx) {
  auth.authorize(ctx, 'admin.users');
  return conn.get().all('SELECT u.id, u.username, u.full_name AS fullName, u.role, u.active, u.failed_count AS failedCount, u.locked_until AS lockedUntil, u.must_change AS mustChange FROM users u ORDER BY u.username');
}

function createUser(ctx, input) {
  auth.authorize(ctx, 'admin.users');
  var db = conn.get();
  var username = v.maxLen(v.required(input, 'username', 'Username'), 40, 'Username');
  if (!/^[a-z][a-z0-9._-]{2,39}$/.test(username)) { throw errors.validation('Username must be 3-40 lowercase letters, digits, dot, dash or underscore'); }
  var fullName = v.maxLen(v.required(input, 'fullName', 'Full name'), 80, 'Full name');
  var role = v.oneOf(input.role, Object.keys(security.ROLE_GRANTS), 'Role');
  var pw = input.password;
  var problem = security.passwordProblem(pw);
  if (problem) { throw errors.validation(problem); }
  if (db.get('SELECT id FROM users WHERE username = ?', [username])) { throw errors.conflict('Username already exists'); }
  var providerId = input.providerId ? parseInt(input.providerId, 10) : null;
  if (providerId && !db.get('SELECT id FROM providers WHERE id = ?', [providerId])) { throw errors.validation('Select a valid provider'); }
  return db.transaction(function () {
    var salt = security.newSalt();
    var r = db.run('INSERT INTO users (username, full_name, role, salt, hash, iterations, must_change, provider_id, created_at) VALUES (?,?,?,?,?,?,1,?,?)',
      [username, fullName, role, salt, security.hashPassword(pw, salt, cfg.pbkdf2Iterations), cfg.pbkdf2Iterations, providerId, now()]);
    audit.record(ctx.username, 'user.create', 'user', r.lastId, 'success', username + ' as ' + role);
    return { id: r.lastId };
  });
}

function setUserActive(ctx, userId, active) {
  auth.authorize(ctx, 'admin.users');
  var db = conn.get();
  var u = db.get('SELECT * FROM users WHERE id = ?', [userId]);
  if (!u) { throw errors.notFound('User'); }
  if (u.id === ctx.id && !active) { throw errors.conflict('You cannot deactivate your own account'); }
  return db.transaction(function () {
    db.run('UPDATE users SET active = ? WHERE id = ?', [active ? 1 : 0, userId]);
    if (!active) { db.run('DELETE FROM sessions WHERE user_id = ?', [userId]); }
    audit.record(ctx.username, active ? 'user.enable' : 'user.disable', 'user', userId, 'success', u.username);
  });
}

function unlockUser(ctx, userId) {
  auth.authorize(ctx, 'admin.users');
  var db = conn.get();
  var u = db.get('SELECT username FROM users WHERE id = ?', [userId]);
  if (!u) { throw errors.notFound('User'); }
  db.transaction(function () {
    db.run('UPDATE users SET failed_count = 0, locked_until = NULL WHERE id = ?', [userId]);
    audit.record(ctx.username, 'user.unlock', 'user', userId, 'success', u.username);
  });
  return { unlocked: true };
}

function listRoles(ctx) {
  auth.authorize(ctx, 'admin.users');
  return Object.keys(security.ROLE_GRANTS).map(function (r) {
    return { name: r, description: security.ROLE_DESCRIPTIONS[r], permissions: security.ROLE_GRANTS[r].slice().sort() };
  });
}

function getSettings(ctx) {
  auth.authorize(ctx, 'admin.config');
  return conn.get().all('SELECT key, value, description FROM settings ORDER BY key');
}

function setSetting(ctx, key, value) {
  auth.authorize(ctx, 'admin.config');
  var db = conn.get();
  var s = db.get('SELECT * FROM settings WHERE key = ?', [key]);
  if (!s) { throw errors.notFound('Setting'); }
  var str = String(value).trim();
  if (str === '' || str.length > 200) { throw errors.validation('Value must be 1-200 characters'); }
  db.transaction(function () {
    db.run('UPDATE settings SET value = ? WHERE key = ?', [str, key]);
    audit.record(ctx.username, 'setting.change', 'setting', key, 'success', str);
  });
  return { key: key, value: str };
}

function searchAudit(ctx, q) {
  auth.authorize(ctx, 'audit.read');
  return audit.search(q, cfg.searchLimit);
}

function recentErrors(ctx) {
  auth.authorize(ctx, 'audit.read');
  return conn.get().all('SELECT * FROM error_log ORDER BY id DESC LIMIT 50');
}

function jobHistory(ctx) {
  auth.authorize(ctx, 'audit.read');
  return conn.get().all('SELECT * FROM job_runs ORDER BY id DESC LIMIT 50');
}

// ---- reports -------------------------------------------------------------
var REPORTS = {
  'appointments-by-status': {
    title: 'Appointments by status', permission: 'report.read',
    columns: [{ key: 'status', title: 'Status' }, { key: 'count', title: 'Count' }],
    sql: 'SELECT status, COUNT(*) AS count FROM appointments WHERE SUBSTR(start_at,1,10) BETWEEN ? AND ? GROUP BY status ORDER BY status',
    params: ['from', 'to']
  },
  'aged-receivables': {
    title: 'Aged receivables (open balances)', permission: 'billing.read',
    columns: [{ key: 'number', title: 'Invoice' }, { key: 'patient', title: 'Patient' }, { key: 'dueDate', title: 'Due' },
      { key: 'dueDollars', title: 'Balance (USD)' }, { key: 'status', title: 'Status' }],
    sql: "SELECT i.number, p.last_name || ', ' || p.first_name AS patient, i.due_date AS dueDate, i.total_cents - i.insurance_cents - i.adjustment_cents - i.paid_cents AS dueCents, i.status FROM invoices i JOIN patients p ON p.id = i.patient_id WHERE i.status IN ('open','overdue') AND i.due_date BETWEEN ? AND ? ORDER BY i.due_date",
    params: ['from', 'to'], money: ['dueCents']
  },
  'claims-summary': {
    title: 'Insurance claims by status', permission: 'billing.read',
    columns: [{ key: 'status', title: 'Status' }, { key: 'claims', title: 'Claims' }, { key: 'billedDollars', title: 'Billed (USD)' }],
    sql: 'SELECT status, COUNT(*) AS claims, SUM(billed_cents) AS billedCents FROM insurance_claims GROUP BY status ORDER BY status',
    params: [], money: ['billedCents']
  },
  'patient-register': {
    title: 'Patient register', permission: 'patient.read',
    columns: [{ key: 'mrn', title: 'MRN' }, { key: 'name', title: 'Name' }, { key: 'dob', title: 'DOB' }, { key: 'status', title: 'Status' }],
    sql: "SELECT mrn, last_name || ', ' || first_name AS name, dob, status FROM patients WHERE created_at BETWEEN ? AND ? ORDER BY last_name, first_name LIMIT 1000",
    params: ['from', 'to']
  }
};

function reportList(ctx) {
  return Object.keys(REPORTS).filter(function (k) {
    try { auth.authorize(ctx, REPORTS[k].permission); return true; } catch (e) { return false; }
  }).map(function (k) { return { id: k, title: REPORTS[k].title }; });
}

function runReport(ctx, id, q) {
  var def = REPORTS[id];
  if (!def) { throw errors.notFound('Report'); }
  auth.authorize(ctx, def.permission);
  q = q || {};
  var from = q.from ? v.isoDate(q.from, 'From date') : '2000-01-01';
  var to = q.to ? v.isoDate(q.to, 'To date') : v.today();
  if (from > to) { throw errors.validation('From date must be on or before To date'); }
  var rows = conn.get().all(def.sql, def.params.length ? [from, to] : []).map(function (r) {
    var out = {};
    Object.keys(r).forEach(function (k) { out[k] = r[k]; });
    (def.money || []).forEach(function (m) {
      var base = m.replace('Cents', '');
      out[base + 'Dollars'] = (r[m] / 100).toFixed(2);
      delete out[m];
    });
    return out;
  });
  return { id: id, title: def.title, from: from, to: to, generatedAt: now(), columns: def.columns, rows: rows, empty: rows.length === 0 };
}

function reportCsv(ctx, id, q) {
  var rep = runReport(ctx, id, q);
  return csv.toCsv(rep.columns, rep.rows);
}

module.exports = { listUsers: listUsers, createUser: createUser, setUserActive: setUserActive, unlockUser: unlockUser,
  listRoles: listRoles, getSettings: getSettings, setSetting: setSetting, searchAudit: searchAudit, recentErrors: recentErrors,
  jobHistory: jobHistory, reportList: reportList, runReport: runReport, reportCsv: reportCsv, REPORTS: REPORTS };
