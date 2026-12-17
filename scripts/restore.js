'use strict';
// Restores a backup over the demo database. Refuses to overwrite an existing database unless it is the demo one,
// refuses a backup without the demo marker, and keeps the replaced file as <name>.before-restore.
// Usage: node scripts/restore.js backups\careconnect-....sqlite   (stop the server first)
var fs = require('fs');
var cfg = require('../server/config');
var Database = require('../server/db/database');
var src = process.argv[2];
function fail(m) { console.error('REFUSED: ' + m); process.exit(2); }
function marker(file) { var d = new Database(file).open(false); var m = d.scalar("SELECT value FROM meta WHERE key = 'marker'"); d.close(); return m; }
if (!src || !fs.existsSync(src)) { fail('give the path of an existing backup file.'); }
if (marker(src) !== cfg.databaseMarker) { fail('backup is not a labelled CareConnect demo database.'); }
if (fs.existsSync(cfg.databasePath)) {
  if (marker(cfg.databasePath) !== cfg.databaseMarker) { fail('the current database is not the labelled demo database.'); }
  fs.copyFileSync(cfg.databasePath, cfg.databasePath + '.before-restore');
}
fs.copyFileSync(src, cfg.databasePath);
console.log('Restored ' + src + ' -> ' + cfg.databasePath + ' (previous file kept as .before-restore).');
