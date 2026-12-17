'use strict';
// Reports the facts the install guide depends on. Read-only.
var fs = require('fs');
var path = require('path');
var cfg = require('../server/config');
var pkg = require('../package.json');
var rows = [];
function row(k, v) { rows.push(k + ': ' + v); }
row('node', process.version);
row('platform', process.platform + ' ' + process.arch);
Object.keys(pkg.dependencies).concat(Object.keys(pkg.devDependencies)).forEach(function (d) {
  var p = path.join(cfg.root, 'node_modules', d, 'package.json');
  row('module ' + d, fs.existsSync(p) ? require(p).version + (require(p).version === (pkg.dependencies[d] || pkg.devDependencies[d]) ? '' : ' (pinned ' + (pkg.dependencies[d] || pkg.devDependencies[d]) + ')') : 'MISSING - run npm install');
});
row('config file', fs.existsSync(path.join(cfg.root, 'config', 'config.json')) ? 'config/config.json' : 'config/config.template.json (defaults)');
row('bind', cfg.host + ':' + cfg.port);
row('database', cfg.databasePath + (fs.existsSync(cfg.databasePath) ? ' (exists)' : ' (missing - run scripts\\init-db.bat)'));
var chrome = ['C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe'].filter(fs.existsSync)[0];
row('chrome for client tests', chrome || 'not found (set CHROME_BIN)');
console.log(rows.join('\n'));
