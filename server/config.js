// Loads config/config.json (copy of the template). Environment variables override a few keys
// so that tests and scripts can point at an isolated database. No credentials live here.
'use strict';
var fs = require('fs');
var path = require('path');

var ROOT = path.resolve(__dirname, '..');

function load() {
  var file = process.env.CARE_CONFIG || path.join(ROOT, 'config', 'config.json');
  if (!fs.existsSync(file)) { file = path.join(ROOT, 'config', 'config.template.json'); }
  var cfg = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (process.env.CARE_DB) { cfg.databaseFile = process.env.CARE_DB; }
  if (process.env.CARE_PORT) { cfg.port = parseInt(process.env.CARE_PORT, 10); }
  if (process.env.CARE_HOST) { cfg.host = process.env.CARE_HOST; }
  cfg.root = ROOT;
  cfg.databasePath = path.isAbsolute(cfg.databaseFile) ? cfg.databaseFile : path.join(ROOT, cfg.databaseFile);
  cfg.logPath = path.isAbsolute(cfg.logFile) ? cfg.logFile : path.join(ROOT, cfg.logFile);
  return cfg;
}

module.exports = load();
module.exports.reload = load;
