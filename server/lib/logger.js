'use strict';
// Minimal file + console logger. Never pass secrets to it; log() strips obvious password fields.
var fs = require('fs');
var path = require('path');
var cfg = require('../config');

var silent = false;
function scrub(obj) {
  if (!obj || typeof obj !== 'object') { return obj; }
  var out = {};
  Object.keys(obj).forEach(function (k) {
    out[k] = /pass|secret|token|hash|salt/i.test(k) ? '***' : obj[k];
  });
  return out;
}
function write(level, msg, meta) {
  var line = new Date().toISOString() + ' ' + level + ' ' + msg + (meta ? ' ' + JSON.stringify(scrub(meta)) : '');
  if (!silent) { console.log(line); }
  try {
    fs.mkdirSync(path.dirname(cfg.logPath), { recursive: true });
    fs.appendFileSync(cfg.logPath, line + '\n');
  } catch (e) { /* logging must never break a request */ }
}
module.exports = {
  info: function (m, x) { write('INFO', m, x); },
  warn: function (m, x) { write('WARN', m, x); },
  error: function (m, x) { write('ERROR', m, x); },
  setSilent: function (v) { silent = !!v; }
};
