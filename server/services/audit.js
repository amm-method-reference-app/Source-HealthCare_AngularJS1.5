'use strict';
// Audit trail. Written inside the caller's transaction where one exists, so an audit row and its
// business change commit or roll back together. Denied attempts are written outside (they have no change).
var conn = require('../db/connection');

function now() { return new Date().toISOString(); }

function record(username, action, entity, entityId, outcome, detail) {
  conn.get().run(
    'INSERT INTO audit_log (at, username, action, entity, entity_id, outcome, detail) VALUES (?,?,?,?,?,?,?)',
    [now(), username || 'anonymous', action, entity, entityId === undefined || entityId === null ? null : String(entityId), outcome || 'success', detail || null]);
}

function search(filters, limit) {
  var where = [], params = [];
  filters = filters || {};
  if (filters.username) { where.push('username = ?'); params.push(filters.username); }
  if (filters.entity) { where.push('entity = ?'); params.push(filters.entity); }
  if (filters.outcome) { where.push('outcome = ?'); params.push(filters.outcome); }
  if (filters.action) { where.push('action LIKE ?'); params.push('%' + filters.action + '%'); }
  if (filters.from) { where.push('at >= ?'); params.push(filters.from); }
  if (filters.to) { where.push('at <= ?'); params.push(filters.to + 'T23:59:59.999Z'); }
  params.push(limit);
  return conn.get().all('SELECT * FROM audit_log' + (where.length ? ' WHERE ' + where.join(' AND ') : '') + ' ORDER BY id DESC LIMIT ?', params);
}

function logError(source, message) {
  try { conn.get().run('INSERT INTO error_log (at, source, message) VALUES (?,?,?)', [now(), source, String(message).slice(0, 500)]); }
  catch (e) { /* never throw from the error logger */ }
}

module.exports = { record: record, search: search, logError: logError, now: now };
