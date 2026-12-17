'use strict';
// Builds an isolated demo database in the OS temp folder for each spec file. Never touches data/.
var fs = require('fs');
var os = require('os');
var path = require('path');
var cfg = require('../../server/config');
var seed = require('../../server/db/seed');
var conn = require('../../server/db/connection');
var auth = require('../../server/services/auth');
var logger = require('../../server/lib/logger');

logger.setSilent(true);
cfg.logPath = path.join(os.tmpdir(), 'careconnect-test-' + process.pid + '.log');
var counter = 0;

function freshDb(opts) {
  var file = path.join(os.tmpdir(), 'careconnect-test-' + process.pid + '-' + (++counter) + '.sqlite');
  if (fs.existsSync(file)) { fs.unlinkSync(file); }
  var out = seed.seedDatabase(file, opts);
  conn.close();
  cfg.databasePath = file;
  conn.open(false);
  return { file: file, passwords: out.passwords, counts: out.counts };
}
function cleanup(file) { conn.close(); try { fs.unlinkSync(file); } catch (e) { /* ignore */ } }

// Signs in using the real login path and returns a context usable by services.
function ctxFor(env, username) {
  var res = auth.login(username, env.passwords[username]);
  return auth.resolve(res.token);
}
// Expects fn to throw an AppError with the given status (and optional message fragment).
function expectError(fn, status, fragment) {
  var thrown = null;
  try { fn(); } catch (e) { thrown = e; }
  expect(thrown).not.toBeNull();
  if (thrown) {
    expect(thrown.status).toBe(status);
    if (fragment) { expect(thrown.message).toContain(fragment); }
  }
}
function nextWeekday(hour) {
  var d = new Date(Date.now() + 3 * 86400000);
  return d.toISOString().slice(0, 10) + 'T' + (hour < 10 ? '0' : '') + hour + ':00';
}
module.exports = { freshDb: freshDb, cleanup: cleanup, ctxFor: ctxFor, expectError: expectError, nextWeekday: nextWeekday };
