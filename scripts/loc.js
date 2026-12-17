'use strict';
// Reproducible line counter. Counts non-blank lines per category; comment-only lines are reported separately
// for JS/CSS/SQL so the headline figure is "code lines" (non-blank, non-comment-only).
// Excludes node_modules, data, logs, backups, docs, package-lock.json, Markdown and generated files.
// Usage: node scripts/loc.js [--json]
var fs = require('fs');
var path = require('path');
var root = path.resolve(__dirname, '..');
var SKIP = ['node_modules', 'data', 'logs', 'backups', 'docs', '.git'];
var files = [];
(function walk(dir) {
  fs.readdirSync(dir).forEach(function (n) {
    var p = path.join(dir, n);
    if (fs.statSync(p).isDirectory()) { if (SKIP.indexOf(n) < 0) { walk(p); } return; }
    if (n === 'package-lock.json' || path.extname(n).toLowerCase() === '.md') { return; }
    files.push(p);
  });
}(root));

function category(rel) {
  var ext = path.extname(rel).toLowerCase();
  var test = /^test[\\/]/.test(rel);
  if (ext === '.js') { return test ? 'Test code (JS)' : (/^client[\\/]/.test(rel) ? 'Application code: client JS' : (/^scripts[\\/]/.test(rel) ? 'Scripts (JS)' : 'Application code: server JS')); }
  if (ext === '.sql') { return 'SQL schema'; }
  if (ext === '.css') { return 'CSS'; }
  if (ext === '.html') { return 'HTML'; }
  if (ext === '.json') { return 'JSON/config'; }
  if (ext === '.bat') { return 'Scripts (batch)'; }
  if (ext === '.md') { return 'Markdown'; }
  return 'Other';
}
function commentOnly(line, ext) {
  var t = line.trim();
  if (ext === '.js') { return /^(\/\/|\/\*|\*)/.test(t); }
  if (ext === '.sql') { return /^--/.test(t); }
  if (ext === '.css') { return /^(\/\*|\*)/.test(t); }
  if (ext === '.bat') { return /^(rem\s|::)/i.test(t); }
  return false;
}
var table = {};
files.forEach(function (f) {
  var rel = path.relative(root, f);
  var ext = path.extname(f).toLowerCase();
  var cat = category(rel);
  var c = table[cat] || (table[cat] = { files: 0, code: 0, comment: 0 });
  c.files++;
  fs.readFileSync(f, 'utf8').split(/\r?\n/).forEach(function (l) {
    if (!l.trim()) { return; }
    if (commentOnly(l, ext)) { c.comment++; } else { c.code++; }
  });
});
var order = Object.keys(table).sort();
var sum = function (names) { return names.reduce(function (s, n) { return s + (table[n] ? table[n].code : 0); }, 0); };
var app = sum(['Application code: server JS', 'Application code: client JS']);
var tests = sum(['Test code (JS)']);
var result = { categories: table, applicationCodeLines: app, testCodeLines: tests,
  allCodeLines: order.reduce(function (s, n) { return s + table[n].code; }, 0),
  allFiles: order.reduce(function (s, n) { return s + table[n].files; }, 0) };
if (process.argv.indexOf('--json') > 0) { console.log(JSON.stringify(result, null, 2)); process.exit(0); }
console.log('Category'.padEnd(32) + 'Files'.padStart(6) + 'Code'.padStart(8) + 'Comment'.padStart(9));
order.forEach(function (n) { console.log(n.padEnd(32) + String(table[n].files).padStart(6) + String(table[n].code).padStart(8) + String(table[n].comment).padStart(9)); });
console.log('-'.repeat(55));
console.log('Application code (server+client JS): ' + app);
console.log('Test code: ' + tests);
console.log('All non-blank, non-comment lines in every counted file type: ' + result.allCodeLines + ' in ' + result.allFiles + ' files');
