'use strict';
var h = require('./helper');
var conn = require('../../server/db/connection');
var auth = require('../../server/services/auth');
var security = require('../../server/lib/security');
var cfg = require('../../server/config');

describe('authentication and sessions', function () {
  var env;
  beforeAll(function () { env = h.freshDb(); });
  afterAll(function () { h.cleanup(env.file); });

  it('logs in with the stored salt/hash and returns permissions', function () {
    var res = auth.login('dr.rennick', env.passwords['dr.rennick']);
    expect(res.token.length).toBeGreaterThan(20);
    expect(res.user.role).toBe('physician');
    expect(res.user.permissions).toContain('rx.write');
    expect(res.mustChange).toBe(true);
  });
  it('stores a distinct salt per user and never the plain password', function () {
    var rows = conn.get().all('SELECT salt, hash FROM users');
    var salts = {};
    rows.forEach(function (r) { salts[r.salt] = true; expect(r.hash).not.toContain(env.passwords['admin']); });
    expect(Object.keys(salts).length).toBe(rows.length);
  });
  it('rejects a wrong password with a generic message', function () {
    h.expectError(function () { auth.login('nurse.ellis', 'nope'); }, 401, 'Invalid username or password');
  });
  it('rejects unknown users with the same message', function () {
    h.expectError(function () { auth.login('ghost', 'x'); }, 401, 'Invalid username or password');
  });
  it('locks the account after the configured failures, even for the right password', function () {
    for (var i = 0; i < cfg.maxFailedLogins - 1; i++) { h.expectError(function () { auth.login('billing.varga', 'bad'); }, 401); }
    h.expectError(function () { auth.login('billing.varga', 'bad'); }, 423, 'locked');
    h.expectError(function () { auth.login('billing.varga', env.passwords['billing.varga']); }, 423);
    var admin = h.ctxFor(env, 'admin');
    var user = conn.get().get("SELECT id FROM users WHERE username = 'billing.varga'");
    require('../../server/services/admin').unlockUser(admin, user.id);
    expect(auth.login('billing.varga', env.passwords['billing.varga']).token).toBeTruthy();
  });
  it('expires sessions and deletes the expired token', function () {
    var res = auth.login('nurse.ellis', env.passwords['nurse.ellis']);
    conn.get().run('UPDATE sessions SET expires_at = ? WHERE token = ?', ['2000-01-01T00:00:00.000Z', res.token]);
    h.expectError(function () { auth.resolve(res.token); }, 401, 'expired');
    expect(conn.get().scalar('SELECT COUNT(*) FROM sessions WHERE token = ?', [res.token])).toBe(0);
  });
  it('logout invalidates the token', function () {
    var res = auth.login('nurse.ellis', env.passwords['nurse.ellis']);
    auth.logout(res.token);
    h.expectError(function () { auth.resolve(res.token); }, 401);
  });
  it('changes password only with the right current password and a strong new one', function () {
    var ctx = h.ctxFor(env, 'frontdesk.hart');
    h.expectError(function () { auth.changePassword(ctx, 'wrong', 'NewPassw0rdOK'); }, 400, 'incorrect');
    h.expectError(function () { auth.changePassword(ctx, env.passwords['frontdesk.hart'], 'short'); }, 400);
    auth.changePassword(ctx, env.passwords['frontdesk.hart'], 'BrandNewPass1');
    expect(auth.login('frontdesk.hart', 'BrandNewPass1').mustChange).toBe(false);
    h.expectError(function () { auth.login('frontdesk.hart', env.passwords['frontdesk.hart']); }, 401);
  });
  it('denies a missing permission and audits the denial', function () {
    var ctx = h.ctxFor(env, 'billing.mensah');
    h.expectError(function () { auth.authorize(ctx, 'rx.write'); }, 403);
    var n = conn.get().scalar("SELECT COUNT(*) FROM audit_log WHERE outcome = 'denied' AND username = 'billing.mensah'");
    expect(n).toBeGreaterThan(0);
  });
  it('hashes deterministically and verifies in constant form', function () {
    var salt = security.newSalt();
    var hash = security.hashPassword('Abcdefghi1', salt, 1000);
    expect(security.verifyPassword('Abcdefghi1', salt, 1000, hash)).toBe(true);
    expect(security.verifyPassword('abcdefghi1', salt, 1000, hash)).toBe(false);
  });
});
