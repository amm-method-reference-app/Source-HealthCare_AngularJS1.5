(function () {
  'use strict';
  var app = angular.module('careApp');

  app.component('careLabs', {
    template:
      '<section class="card"><h1>Laboratory</h1>' +
      '<form class="row" ng-submit="$ctrl.find()"><label>Patient MRN <input ng-model="$ctrl.mrn" required></label><button type="submit">Open</button></form>' +
      '<div class="error" ng-if="$ctrl.error">{{$ctrl.error}}</div>' +
      '<div ng-if="$ctrl.patient"><h2>{{$ctrl.patient.lastName}}, {{$ctrl.patient.firstName}}</h2>' +
      '<form class="row" ng-submit="$ctrl.order()"><label>Test <select ng-model="$ctrl.test"><option ng-repeat="t in $ctrl.tests" value="{{t.code}}">{{t.name}} ({{t.unit}})</option></select></label><button type="submit" ng-disabled="!$ctrl.test">Order</button></form>' +
      '<p class="empty" ng-if="!$ctrl.orders.length">No lab orders.</p>' +
      '<table ng-if="$ctrl.orders.length"><thead><tr><th>Test</th><th>Ordered</th><th>Status</th><th>Result</th><th></th></tr></thead><tbody>' +
      '<tr ng-repeat="o in $ctrl.orders"><td>{{o.test}}</td><td>{{o.orderedAt | dt}}</td><td>{{o.status}}</td><td class="flag-{{o.flag}}">{{o.value}} {{o.unit}} {{o.flag}}</td>' +
      '<td><span ng-if="o.status===\'ordered\' && $ctrl.canResult"><input class="short" ng-model="o.entry" placeholder="value"> <button type="button" ng-click="$ctrl.result(o)">Enter result</button></span></td></tr></tbody></table></div></section>',
    controller: ['Api', 'Session', 'Flash', '$location', function (Api, Session, Flash, $location) {
      var ctrl = this;
      ctrl.canResult = Session.can('lab.result');
      Api.get('/lookups/labs').then(function (t) { ctrl.tests = t; }, angular.noop);
      function load() { Api.get('/patients/' + ctrl.patient.id + '/labs').then(function (o) { ctrl.orders = o; }, function (e) { ctrl.error = e.message; }); }
      function open(p) { ctrl.patient = p; ctrl.error = null; load(); }
      ctrl.find = function () {
        ctrl.error = null;
        Api.get('/patients', { mrn: ctrl.mrn }).then(function (r) {
          if (r.items.length) { open(r.items[0]); } else { ctrl.patient = null; ctrl.error = 'No patient with that MRN'; }
        }, function (e) { ctrl.error = e.message; });
      };
      if ($location.search().patient) { Api.get('/patients/' + $location.search().patient).then(open, angular.noop); }
      ctrl.order = function () { Api.post('/labs/orders', { patientId: ctrl.patient.id, testCode: ctrl.test }).then(load, function (e) { Flash.error(e.message); }); };
      ctrl.result = function (o) {
        Api.post('/labs/orders/' + o.id + '/result', { value: o.entry }).then(function (r) { Flash.info('Result entered: ' + r.flag); load(); }, function (e) { Flash.error(e.message); });
      };
    }]
  });

  app.component('careLabReview', {
    template:
      '<section class="card"><h1>Results awaiting review</h1><div class="error" ng-if="$ctrl.error">{{$ctrl.error}}</div>' +
      '<p class="empty" ng-if="!$ctrl.queue.length && !$ctrl.error">Nothing to review.</p>' +
      '<table ng-if="$ctrl.queue.length"><thead><tr><th>Patient</th><th>Test</th><th>Result</th><th>Flag</th><th>Note</th><th></th></tr></thead><tbody>' +
      '<tr ng-repeat="q in $ctrl.queue" class="flag-{{q.flag}}"><td>{{q.patient}} ({{q.mrn}})</td><td>{{q.test}}</td><td>{{q.value}} {{q.unit}}</td><td>{{q.flag}}</td>' +
      '<td><input ng-model="q.note" maxlength="300"></td><td><button type="button" ng-click="$ctrl.review(q)">Mark reviewed</button></td></tr></tbody></table></section>',
    controller: ['Api', 'Flash', function (Api, Flash) {
      var ctrl = this;
      function load() { Api.get('/labs/queue').then(function (q) { ctrl.queue = q; }, function (e) { ctrl.error = e.message; }); }
      ctrl.review = function (q) { Api.post('/labs/orders/' + q.id + '/review', { note: q.note }).then(load, function (e) { Flash.error(e.message); }); };
      load();
    }]
  });
}());
