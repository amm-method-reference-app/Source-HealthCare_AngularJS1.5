'use strict';
// Builds the Express app: static AngularJS client + JSON API. Used by the server entry point and by tests.
var express = require('express');
var path = require('path');
var createApi = require('./api');
var cfg = require('./config');

function createApp() {
  var app = express();
  app.disable('x-powered-by');
  app.use(function (req, res, next) {
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('X-Frame-Options', 'DENY');
    res.set('Cache-Control', 'no-store');
    next();
  });
  app.use('/api', createApi());
  var client = path.join(cfg.root, 'client');
  app.use('/vendor/angular', express.static(path.join(cfg.root, 'node_modules', 'angular')));
  app.use('/vendor/angular-route', express.static(path.join(cfg.root, 'node_modules', 'angular-route')));
  app.use(express.static(client));
  return app;
}

module.exports = createApp;
