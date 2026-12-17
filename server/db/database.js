'use strict';
// SQLite access through sql.js (pure JavaScript build of SQLite). The whole database lives in memory
// and is written to disk (atomic temp-file + rename) after every committed top-level transaction.
// Node is single-threaded and sql.js is synchronous, so transactions are naturally serialised.
var fs = require('fs');
var path = require('path');
var SQL = require('sql.js');

function Database(file) {
  this.file = file;
  this.db = null;
  this.depth = 0;
  this.failAfter = null; // test hook: throw after N statements inside a transaction
  this.stmtCount = 0;
}

Database.prototype.open = function (createIfMissing) {
  var exists = fs.existsSync(this.file);
  if (!exists && !createIfMissing) {
    var err = new Error('Database file not found: ' + this.file + '. Run scripts\\init-db.bat first.');
    err.code = 'DB_MISSING';
    throw err;
  }
  this.db = exists ? new SQL.Database(fs.readFileSync(this.file)) : new SQL.Database();
  this.db.run('PRAGMA foreign_keys = ON');
  return this;
};

Database.prototype.close = function () {
  if (this.db) { this.db.close(); this.db = null; }
};

Database.prototype.persist = function () {
  var data = Buffer.from(this.db.export());
  fs.mkdirSync(path.dirname(this.file), { recursive: true });
  var tmp = this.file + '.tmp';
  fs.writeFileSync(tmp, data);
  // Windows can briefly lock the target (scanners, indexers); retry the rename a few times.
  var attempt = 0;
  for (;;) {
    try { fs.renameSync(tmp, this.file); break; } catch (e) {
      if (++attempt >= 8 || (e.code !== 'EPERM' && e.code !== 'EBUSY' && e.code !== 'EACCES')) { throw e; }
      var until = Date.now() + 25 * attempt;
      while (Date.now() < until) { /* short synchronous back-off */ }
    }
  }
  this.db.run('PRAGMA foreign_keys = ON'); // export() resets some connection state in old builds
};

function bind(params) { return params && params.length ? params : undefined; }

Database.prototype._tick = function () {
  if (this.failAfter !== null && this.depth > 0) {
    this.stmtCount++;
    if (this.stmtCount > this.failAfter) {
      this.failAfter = null;
      throw new Error('Injected failure (test hook)');
    }
  }
};

Database.prototype.all = function (sql, params) {
  this._tick();
  var stmt = this.db.prepare(sql);
  try {
    stmt.bind(bind(params));
    var rows = [];
    while (stmt.step()) { rows.push(stmt.getAsObject()); }
    return rows;
  } finally { stmt.free(); }
};

Database.prototype.get = function (sql, params) {
  var rows = this.all(sql, params);
  return rows.length ? rows[0] : null;
};

Database.prototype.scalar = function (sql, params) {
  var row = this.get(sql, params);
  if (!row) { return null; }
  return row[Object.keys(row)[0]];
};

// Executes a write. Returns { lastId, changes }.
Database.prototype.run = function (sql, params) {
  this._tick();
  this.db.run(sql, bind(params));
  var changes = this.db.getRowsModified();
  var idRow = this.db.exec('SELECT last_insert_rowid()');
  return { lastId: idRow[0].values[0][0], changes: changes };
};

Database.prototype.exec = function (sql) { this.db.exec(sql); };

// Runs fn inside BEGIN/COMMIT. Any throw rolls everything back. Nested calls join the outer transaction.
Database.prototype.transaction = function (fn) {
  if (this.depth > 0) { return fn(); }
  this.db.run('BEGIN');
  this.depth = 1;
  this.stmtCount = 0;
  try {
    var result = fn();
    this.db.run('COMMIT');
    this.depth = 0;
    this.persist();
    return result;
  } catch (e) {
    this.depth = 0;
    this.failAfter = null;
    try { this.db.run('ROLLBACK'); } catch (ignore) { /* already rolled back */ }
    throw e;
  }
};

Database.prototype.count = function (table) { return this.scalar('SELECT COUNT(*) FROM ' + table); };

module.exports = Database;
