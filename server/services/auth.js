'use strict';
// Authentication, sessions, lockout and the single authorisation gate (authorize) used by every service.
var conn = require('../db/connection');
var cfg = require('../config');
var errors = require('../lib/errors');
var security = require('../lib/security');
var audit = require('./audit');

function addMinutes(date, m) { return new Date(date.getTime() + m * 60000); }

function permissionsFor(role) {
  return conn.get().all('SELECT permission FROM role_permissions WHERE role = ? ORDER BY permission', [role])
    .map(function (r) { return r.permission; });
}

function login(username, password) {
  var db = conn.get();
  var user = db.get('SELECT * FROM users WHERE username = ?', [String(username || '')]);
  var now = new Date();
  if (!user || !user.active) {
    audit.record(username, 'login', 'user', null, 'failure', 'unknown or inactive user');
    throw errors.unauthorized('Invalid username or password');
  }
  if (user.locked_until && new Date(user.locked_until) > now) {
    audit.record(user.username, 'login', 'user', user.id, 'denied', 'account locked');
    throw errors.locked('Account is locked. Try again after ' + user.locked_until);
  }
  if (!security.verifyPassword(password, user.salt, user.iterations, user.hash)) {
    var failed = user.failed_count + 1;
    var lockedUntil = null;
    if (failed >= cfg.maxFailedLogins) { lockedUntil = addMinutes(now, cfg.lockoutMinutes).toISOString(); failed = 0; }
    db.run('UPDATE users SET failed_count = ?, locked_until = ? WHERE id = ?', [failed, lockedUntil, user.id]);
    audit.record(user.username, 'login', 'user', user.id, 'failure', lockedUntil ? 'locked out' : 'bad password');
    if (lockedUntil) { db.persist(); throw errors.locked('Too many failed attempts. Account locked for ' + cfg.lockoutMinutes + ' minutes'); }
    db.persist();
    throw errors.unauthorized('Invalid username or password');
  }
  var token = security.newToken();
  db.transaction(function () {
    db.run('UPDATE users SET failed_count = 0, locked_until = NULL WHERE id = ?', [user.id]);
    db.run('INSERT INTO sessions (token, user_id, created_at, last_seen, expires_at) VALUES (?,?,?,?,?)',
      [token, user.id, now.toISOString(), now.toISOString(), addMinutes(now, cfg.sessionMinutes).toISOString()]);
    audit.record(user.username, 'login', 'user', user.id, 'success');
  });
  return { token: token, user: publicUser(user), mustChange: !!user.must_change, expiresInMinutes: cfg.sessionMinutes };
}

function publicUser(u) {
  return { id: u.id, username: u.username, fullName: u.full_name, role: u.role, providerId: u.provider_id || null,
    permissions: permissionsFor(u.role) };
}

// Resolves a token to a user context, sliding the expiry. Throws 401 if missing/expired.
function resolve(token) {
  if (!token) { throw errors.unauthorized(); }
  var db = conn.get();
  var s = db.get('SELECT s.*, u.username, u.full_name, u.role, u.active, u.provider_id, u.id AS uid, u.must_change FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?', [token]);
  var now = new Date();
  if (!s || !s.active) { throw errors.unauthorized('Session not found'); }
  if (new Date(s.expires_at) <= now) {
    db.run('DELETE FROM sessions WHERE token = ?', [token]);
    throw errors.unauthorized('Session expired. Please sign in again');
  }
  db.run('UPDATE sessions SET last_seen = ?, expires_at = ? WHERE token = ?',
    [now.toISOString(), addMinutes(now, cfg.sessionMinutes).toISOString(), token]);
  return { id: s.uid, username: s.username, fullName: s.full_name, role: s.role, providerId: s.provider_id || null,
    mustChange: !!s.must_change, token: token };
}

function logout(token) {
  var db = conn.get();
  var s = db.get('SELECT u.username, u.id FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?', [token]);
  db.transaction(function () {
    db.run('DELETE FROM sessions WHERE token = ?', [token]);
    if (s) { audit.record(s.username, 'logout', 'user', s.id, 'success'); }
  });
}

// The trusted-boundary check. Every service function that touches protected data calls this first.
function authorize(ctx, permission) {
  if (!ctx || !ctx.role) { throw errors.unauthorized(); }
  var ok = conn.get().get('SELECT 1 AS x FROM role_permissions WHERE role = ? AND permission = ?', [ctx.role, permission]);
  if (!ok) {
    audit.record(ctx.username, 'authorize:' + permission, 'permission', null, 'denied', 'role ' + ctx.role);
    conn.get().persist();
    throw errors.forbidden();
  }
}

function changePassword(ctx, oldPassword, newPassword) {
  var db = conn.get();
  var u = db.get('SELECT * FROM users WHERE id = ?', [ctx.id]);
  if (!security.verifyPassword(oldPassword, u.salt, u.iterations, u.hash)) {
    audit.record(ctx.username, 'password.change', 'user', u.id, 'failure', 'old password mismatch');
    db.persist();
    throw errors.validation('Current password is incorrect');
  }
  var problem = security.passwordProblem(newPassword);
  if (problem) { throw errors.validation(problem); }
  if (newPassword === oldPassword) { throw errors.validation('New password must differ from the current one'); }
  db.transaction(function () {
    var salt = security.newSalt();
    db.run('UPDATE users SET salt = ?, hash = ?, iterations = ?, must_change = 0 WHERE id = ?',
      [salt, security.hashPassword(newPassword, salt, cfg.pbkdf2Iterations), cfg.pbkdf2Iterations, u.id]);
    audit.record(ctx.username, 'password.change', 'user', u.id, 'success');
  });
  return { changed: true };
}

function purgeExpiredSessions() {
  var db = conn.get();
  var r = db.run('DELETE FROM sessions WHERE expires_at <= ?', [new Date().toISOString()]);
  if (r.changes) { db.persist(); }
  return r.changes;
}

module.exports = { login: login, logout: logout, resolve: resolve, authorize: authorize, changePassword: changePassword,
  permissionsFor: permissionsFor, purgeExpiredSessions: purgeExpiredSessions, publicUser: publicUser };
