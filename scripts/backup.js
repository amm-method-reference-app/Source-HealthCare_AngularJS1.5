'use strict';
// Copies the database to backups/careconnect-<timestamp>.sqlite and verifies the copy opens and carries the marker.
var fs = require('fs');
var path = require('path');
var cfg = require('../server/config');
var Database = require('../server/db/database');
if (!fs.existsSync(cfg.databasePath)) { console.error('No database at ' + cfg.databasePath); process.exit(2); }
var dir = path.join(cfg.root, 'backups');
fs.mkdirSync(dir, { recursive: true });
var dest = path.join(dir, 'careconnect-' + new Date().toISOString().replace(/[:.]/g, '-') + '.sqlite');
fs.copyFileSync(cfg.databasePath, dest);
var db = new Database(dest).open(false);
var marker = db.scalar("SELECT value FROM meta WHERE key = 'marker'");
var patients = db.count('patients');
db.close();
if (marker !== cfg.databaseMarker) { fs.unlinkSync(dest); console.error('Backup verification failed (marker mismatch); copy removed.'); process.exit(3); }
console.log('Backup written and verified: ' + dest + ' (' + patients + ' patients)');
