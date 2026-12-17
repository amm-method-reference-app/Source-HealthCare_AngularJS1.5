'use strict';
// Tasks, notifications and patient documents (stored in the database, size-limited, name-sanitised).
var conn = require('../db/connection');
var errors = require('../lib/errors');
var v = require('../lib/validate');
var auth = require('./auth');
var audit = require('./audit');

var MAX_DOC_BYTES = 256 * 1024;
var ALLOWED_EXT = ['txt', 'pdf', 'csv', 'md'];
function now() { return new Date().toISOString(); }

function safeName(name) {
  var base = String(name || '').split(/[\\/]/).pop().replace(/[^A-Za-z0-9._ -]/g, '_').slice(0, 100);
  var ext = (base.split('.').pop() || '').toLowerCase();
  if (!base || ALLOWED_EXT.indexOf(ext) < 0) { throw errors.validation('File type not allowed (use ' + ALLOWED_EXT.join(', ') + ')'); }
  return base;
}

function addDocument(ctx, input) {
  auth.authorize(ctx, 'document.write');
  var db = conn.get();
  var patientId = parseInt(input.patientId, 10);
  if (!db.get('SELECT id FROM patients WHERE id = ?', [patientId])) { throw errors.validation('Select a valid patient'); }
  var name = safeName(input.name);
  var content = String(input.content || '');
  if (!content) { throw errors.validation('File is empty'); }
  var size = Buffer.byteLength(content, 'utf8');
  if (size > MAX_DOC_BYTES) { throw errors.validation('File is larger than 256 KB'); }
  var category = v.oneOf(input.category, ['consent', 'referral', 'lab-report', 'correspondence', 'other'], 'Category');
  return db.transaction(function () {
    var r = db.run('INSERT INTO documents (patient_id, name, category, content, size_bytes, created_by, created_at) VALUES (?,?,?,?,?,?,?)',
      [patientId, name, category, content, size, ctx.id, now()]);
    audit.record(ctx.username, 'document.add', 'patient', patientId, 'success', name);
    return { id: r.lastId };
  });
}

function listDocuments(ctx, patientId) {
  auth.authorize(ctx, 'document.read');
  return conn.get().all('SELECT id, name, category, size_bytes AS sizeBytes, created_at AS createdAt FROM documents WHERE patient_id = ? ORDER BY id DESC', [patientId]);
}

function getDocument(ctx, id) {
  auth.authorize(ctx, 'document.read');
  var d = conn.get().get('SELECT * FROM documents WHERE id = ?', [id]);
  if (!d) { throw errors.notFound('Document'); }
  audit.record(ctx.username, 'document.view', 'document', id, 'success', d.name);
  return { id: d.id, name: d.name, category: d.category, content: d.content };
}

function createTask(ctx, input) {
  auth.authorize(ctx, 'task.write');
  var db = conn.get();
  var title = v.maxLen(v.required(input, 'title', 'Title'), 120, 'Title');
  var assignee = parseInt(input.assignedTo, 10);
  if (!db.get('SELECT id FROM users WHERE id = ? AND active = 1', [assignee])) { throw errors.validation('Assign to an active user'); }
  var priority = v.oneOf(input.priority || 'normal', ['low', 'normal', 'high'], 'Priority');
  var due = input.dueDate ? v.isoDate(input.dueDate, 'Due date') : null;
  return db.transaction(function () {
    var r = db.run('INSERT INTO tasks (title, description, patient_id, assigned_to, due_date, priority, created_by, created_at) VALUES (?,?,?,?,?,?,?,?)',
      [title, v.maxLen(input.description || null, 500, 'Description'), input.patientId || null, assignee, due, priority, ctx.id, now()]);
    db.run('INSERT INTO notifications (user_id, kind, message, created_at) VALUES (?,?,?,?)', [assignee, 'task', 'New task: ' + title, now()]);
    audit.record(ctx.username, 'task.create', 'task', r.lastId, 'success', title);
    return { id: r.lastId };
  });
}

function myTasks(ctx) {
  auth.authorize(ctx, 'task.write');
  return conn.get().all("SELECT t.id, t.title, t.priority, t.due_date AS dueDate, t.status, p.mrn FROM tasks t LEFT JOIN patients p ON p.id = t.patient_id WHERE t.assigned_to = ? AND t.status = 'open' ORDER BY CASE t.priority WHEN 'high' THEN 0 WHEN 'normal' THEN 1 ELSE 2 END, t.due_date", [ctx.id]);
}

function completeTask(ctx, id) {
  auth.authorize(ctx, 'task.write');
  var db = conn.get();
  var r = db.run("UPDATE tasks SET status = 'done', completed_at = ? WHERE id = ? AND assigned_to = ? AND status = 'open'", [now(), id, ctx.id]);
  if (!r.changes) { throw errors.notFound('Open task assigned to you'); }
  audit.record(ctx.username, 'task.complete', 'task', id, 'success');
  return { done: true };
}

function myNotifications(ctx) {
  return conn.get().all('SELECT id, kind, message, is_read AS isRead, created_at AS createdAt FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 50', [ctx.id]);
}

function markNotificationRead(ctx, id) {
  conn.get().run('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?', [id, ctx.id]);
  return { ok: true };
}

module.exports = { addDocument: addDocument, listDocuments: listDocuments, getDocument: getDocument, createTask: createTask,
  myTasks: myTasks, completeTask: completeTask, myNotifications: myNotifications, markNotificationRead: markNotificationRead,
  safeName: safeName, MAX_DOC_BYTES: MAX_DOC_BYTES };
