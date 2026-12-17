'use strict';
// Server entry point: opens the demo database, starts the HTTP server on loopback, runs the job scheduler.
var http = require('http');
var cfg = require('./config');
var conn = require('./db/connection');
var createApp = require('./app');
var batch = require('./jobs/batch');
var log = require('./lib/logger');

function guardDemoDatabase() {
  var marker = conn.get().scalar("SELECT value FROM meta WHERE key = 'marker'");
  if (marker !== cfg.databaseMarker) {
    throw new Error('Refusing to start: database is not the labelled CareConnect demo database.');
  }
  if (['127.0.0.1', 'localhost', '::1'].indexOf(cfg.host) < 0 && !process.env.CARE_ALLOW_REMOTE) {
    throw new Error('Refusing to bind to non-loopback address ' + cfg.host + ' (set CARE_ALLOW_REMOTE=1 to override on a lab network).');
  }
}

function start(callback) {
  try {
    conn.open(false);
    guardDemoDatabase();
  } catch (e) {
    log.error('startup failed', { error: e.message });
    if (callback) { return callback(e); }
    process.exit(1);
  }
  var server = http.createServer(createApp());
  server.listen(cfg.port, cfg.host, function () {
    log.info('CareConnect listening', { host: cfg.host, port: cfg.port, database: cfg.databaseFile });
    if (callback) { callback(null, server); }
  });
  var timer = setInterval(function () { batch.tick(new Date()); }, 60000);
  timer.unref();
  function shutdown() {
    log.info('shutting down');
    clearInterval(timer);
    server.close(function () { conn.close(); process.exit(0); });
    setTimeout(function () { process.exit(0); }, 3000).unref();
  }
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  return server;
}

module.exports = { start: start };
if (require.main === module) { start(); }
