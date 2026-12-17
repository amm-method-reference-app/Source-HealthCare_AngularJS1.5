'use strict';
// Shared singleton connection, opened by the server, jobs and tests.
var cfg = require('../config');
var Database = require('./database');
var current = null;

module.exports = {
  open: function (createIfMissing) {
    current = new Database(cfg.databasePath).open(createIfMissing);
    return current;
  },
  use: function (db) { current = db; return db; },
  get: function () {
    if (!current) { throw new Error('Database is not open'); }
    return current;
  },
  isOpen: function () { return !!current && !!current.db; },
  close: function () { if (current) { current.close(); current = null; } }
};
