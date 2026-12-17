'use strict';
// Deletes the demo database file. Safety rules (all must pass):
//  1. the target must open as a SQLite database carrying the CareConnect DEMO marker,
//  2. the server must be bound to loopback (config host),
//  3. the operator must type the exact confirmation phrase.
// Usage: node scripts/reset-db.js [--yes-i-typed "<phrase>"]   (without the flag it prompts on stdin)
var fs = require('fs');
var readline = require('readline');
var cfg = require('../server/config');
var Database = require('../server/db/database');
var PHRASE = 'DELETE DEMO DATABASE';

function fail(msg) { console.error('REFUSED: ' + msg); process.exit(2); }
if (!fs.existsSync(cfg.databasePath)) { console.log('Nothing to delete: ' + cfg.databasePath + ' does not exist.'); process.exit(0); }
if (['127.0.0.1', 'localhost', '::1'].indexOf(cfg.host) < 0) { fail('configured host ' + cfg.host + ' is not loopback.'); }
var marker = null;
try {
  var db = new Database(cfg.databasePath).open(false);
  marker = db.scalar("SELECT value FROM meta WHERE key = 'marker'");
  db.close();
} catch (e) { fail('file is not a readable CareConnect database (' + e.message + ').'); }
if (marker !== cfg.databaseMarker) { fail('database marker is "' + marker + '", not the labelled demo database.'); }

function doDelete() {
  fs.unlinkSync(cfg.databasePath);
  console.log('Deleted ' + cfg.databasePath + '. Run scripts\\init-db.bat to create a fresh demo database.');
}
var flag = process.argv.indexOf('--yes-i-typed');
if (flag > 0) {
  if (process.argv[flag + 1] !== PHRASE) { fail('confirmation phrase did not match.'); }
  doDelete();
} else {
  var rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  rl.question('This permanently deletes ' + cfg.databasePath + '.\nType "' + PHRASE + '" to continue: ', function (a) {
    rl.close();
    if (a.trim() !== PHRASE) { fail('confirmation phrase did not match; nothing deleted.'); }
    doDelete();
  });
}
