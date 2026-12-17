'use strict';
// RFC 4180 style escaping, plus neutralising spreadsheet formula injection.
function cell(v) {
  if (v === null || v === undefined) { return ''; }
  var s = String(v);
  if (/^[=+\-@\t\r]/.test(s) && isNaN(Number(s))) { s = "'" + s; }
  if (/[",\r\n]/.test(s)) { s = '"' + s.replace(/"/g, '""') + '"'; }
  return s;
}
function toCsv(columns, rows) {
  var lines = [columns.map(function (c) { return cell(c.title); }).join(',')];
  rows.forEach(function (r) {
    lines.push(columns.map(function (c) { return cell(r[c.key]); }).join(','));
  });
  return lines.join('\r\n') + '\r\n';
}
module.exports = { cell: cell, toCsv: toCsv };
