(function () {
  'use strict';
  var app = angular.module('careApp');

  app.component('careLogin', {
    template:
      '<section class="card narrow"><h1>Sign in</h1>' +
      '<p class="muted">Demo system with synthetic data. Use an account from data/demo-accounts.txt.</p>' +
      '<form name="f" ng-submit="$ctrl.submit()" novalidate>' +
      '<label>Username <input name="u" ng-model="$ctrl.username" required autofocus autocomplete="username"></label>' +
      '<label>Password <input type="password" name="p" ng-model="$ctrl.password" required autocomplete="current-password"></label>' +
      '<div class="error" ng-if="$ctrl.error">{{$ctrl.error}}</div>' +
      '<button type="submit" ng-disabled="f.$invalid || $ctrl.busy">{{$ctrl.busy ? "Signing in..." : "Sign in"}}</button>' +
      '</form></section>',
    controller: ['Api', 'Session', 'Flash', '$location', function (Api, Session, Flash, $location) {
      var ctrl = this;
      ctrl.submit = function () {
        if (ctrl.busy) { return; }           // duplicate-submission guard
        ctrl.busy = true; ctrl.error = null;
        Api.post('/login', { username: ctrl.username, password: ctrl.password }).then(function (res) {
          Session.set(res);
          Flash.clear();
          $location.path(res.mustChange ? '/password' : '/dashboard');
        }, function (e) { ctrl.error = e.message; ctrl.password = ''; }).finally(function () { ctrl.busy = false; });
      };
    }]
  });

  app.component('carePassword', {
    template:
      '<section class="card narrow"><h1>Change password</h1>' +
      '<p class="muted" ng-if="$ctrl.forced">You must choose a new password before continuing.</p>' +
      '<form name="f" ng-submit="$ctrl.submit()" novalidate>' +
      '<label>Current password <input type="password" ng-model="$ctrl.oldPassword" required></label>' +
      '<label>New password <input type="password" ng-model="$ctrl.newPassword" required ng-minlength="10"></label>' +
      '<label>Repeat new password <input type="password" ng-model="$ctrl.repeat" required></label>' +
      '<p class="muted">At least 10 characters with upper case, lower case and a digit.</p>' +
      '<div class="error" ng-if="$ctrl.error">{{$ctrl.error}}</div>' +
      '<button type="submit" ng-disabled="f.$invalid || $ctrl.busy">Change password</button>' +
      '</form></section>',
    controller: ['Api', 'Session', 'Flash', '$location', function (Api, Session, Flash, $location) {
      var ctrl = this;
      ctrl.forced = Session.mustChange;
      ctrl.submit = function () {
        if (ctrl.busy) { return; }
        if (ctrl.newPassword !== ctrl.repeat) { ctrl.error = 'The new passwords do not match'; return; }
        ctrl.busy = true; ctrl.error = null;
        Api.post('/password', { oldPassword: ctrl.oldPassword, newPassword: ctrl.newPassword }).then(function () {
          Session.mustChange = false;
          Flash.info('Password changed.');
          $location.path('/dashboard');
        }, function (e) { ctrl.error = e.message; }).finally(function () { ctrl.busy = false; });
      };
    }]
  });
}());
