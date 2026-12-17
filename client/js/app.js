(function () {
  'use strict';
  // Module, routes and permission guards. Written for AngularJS 1.5 (component(), ngRoute, controllerAs).
  var app = angular.module('careApp', ['ngRoute']);

  // route table: path, template component, required permission (null = any signed-in user)
  var ROUTES = [
    { path: '/login', tpl: '<care-login></care-login>', public: true },
    { path: '/password', tpl: '<care-password></care-password>', permission: null },
    { path: '/dashboard', tpl: '<care-dashboard></care-dashboard>', permission: null },
    { path: '/patients', tpl: '<care-patient-search></care-patient-search>', permission: 'patient.read' },
    { path: '/patients/new', tpl: '<care-patient-form></care-patient-form>', permission: 'patient.write' },
    { path: '/patients/:id', tpl: '<care-patient-detail></care-patient-detail>', permission: 'patient.read' },
    { path: '/patients/:id/edit', tpl: '<care-patient-form></care-patient-form>', permission: 'patient.write' },
    { path: '/appointments', tpl: '<care-appointments></care-appointments>', permission: 'appointment.read' },
    { path: '/encounters/:id', tpl: '<care-encounter></care-encounter>', permission: 'clinical.read' },
    { path: '/prescribe', tpl: '<care-prescribe></care-prescribe>', permission: 'rx.write' },
    { path: '/labs', tpl: '<care-labs></care-labs>', permission: 'lab.order' },
    { path: '/lab-review', tpl: '<care-lab-review></care-lab-review>', permission: 'lab.review' },
    { path: '/billing', tpl: '<care-invoices></care-invoices>', permission: 'billing.read' },
    { path: '/billing/:id', tpl: '<care-invoice-detail></care-invoice-detail>', permission: 'billing.read' },
    { path: '/refunds', tpl: '<care-refunds></care-refunds>', permission: 'billing.refund' },
    { path: '/tasks', tpl: '<care-tasks></care-tasks>', permission: 'task.write' },
    { path: '/notifications', tpl: '<care-notifications></care-notifications>', permission: null },
    { path: '/reports', tpl: '<care-reports></care-reports>', permission: 'report.read' },
    { path: '/admin/users', tpl: '<care-admin-users></care-admin-users>', permission: 'admin.users' },
    { path: '/admin/settings', tpl: '<care-admin-settings></care-admin-settings>', permission: 'admin.config' },
    { path: '/admin/audit', tpl: '<care-admin-audit></care-admin-audit>', permission: 'audit.read' },
    { path: '/admin/jobs', tpl: '<care-admin-jobs></care-admin-jobs>', permission: 'audit.read' }
  ];

  app.constant('ROUTES', ROUTES);

  app.config(['$routeProvider', '$httpProvider', function ($routeProvider, $httpProvider) {
    ROUTES.forEach(function (r) {
      $routeProvider.when(r.path, { template: r.tpl, resolve: { guard: ['$q', '$location', 'Session', function ($q, $location, Session) {
        if (r.public) { return true; }
        if (!Session.user) { $location.path('/login'); return $q.reject('not signed in'); }
        if (Session.mustChange && r.path !== '/password') { $location.path('/password'); return $q.reject('password change required'); }
        if (r.permission && !Session.can(r.permission)) { $location.path('/dashboard'); return $q.reject('forbidden'); }
        return true;
      }] } });
    });
    $routeProvider.otherwise({ redirectTo: '/dashboard' });
    $httpProvider.interceptors.push('AuthInterceptor');
  }]);

  // adds the bearer token, and turns 401/network failures into session/connection state
  app.factory('AuthInterceptor', ['$q', '$injector', function ($q, $injector) {
    return {
      request: function (config) {
        var Session = $injector.get('Session');
        if (Session.token && config.url.indexOf('/api/') === 0) { config.headers.Authorization = 'Bearer ' + Session.token; }
        return config;
      },
      responseError: function (rejection) {
        var Session = $injector.get('Session');
        if (rejection.status === 401 && Session.token && rejection.config.url !== '/api/login') {
          Session.clear();
          $injector.get('Flash').error('Your session has ended. Please sign in again.');
          $injector.get('$location').path('/login');
        }
        if (rejection.status <= 0) { Session.online = false; }
        return $q.reject(rejection);
      }
    };
  }]);

  app.run(['$rootScope', '$location', 'Session', function ($rootScope, $location, Session) {
    Session.restore();
    $rootScope.$on('$routeChangeError', function () { /* guard redirected */ });
  }]);
}());
