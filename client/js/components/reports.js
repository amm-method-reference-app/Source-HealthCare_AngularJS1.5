(function () {
  'use strict';
  angular.module('careApp').component('careReports', {
    template:
      '<section class="card"><h1>Reports</h1>' +
      '<form class="row" ng-submit="$ctrl.run()">' +
      '<label>Report <select ng-model="$ctrl.id" required><option ng-repeat="r in $ctrl.list" value="{{r.id}}">{{r.title}}</option></select></label>' +
      '<label>From <input ng-model="$ctrl.q.from" placeholder="YYYY-MM-DD"></label><label>To <input ng-model="$ctrl.q.to" placeholder="YYYY-MM-DD"></label>' +
      '<button type="submit" ng-disabled="!$ctrl.id">Run</button> <button type="button" ng-disabled="!$ctrl.rep" ng-click="$ctrl.csv()">Export CSV</button> <button type="button" ng-disabled="!$ctrl.rep" ng-click="$ctrl.print()">Print</button></form>' +
      '<div class="error" ng-if="$ctrl.error">{{$ctrl.error}}</div>' +
      '<div class="report" ng-if="$ctrl.rep"><h2>{{$ctrl.rep.title}}</h2><p class="muted">{{$ctrl.rep.from}} to {{$ctrl.rep.to}} &middot; generated {{$ctrl.rep.generatedAt | dt}} UTC</p>' +
      '<p class="empty" ng-if="$ctrl.rep.empty">No data for this period.</p>' +
      '<table ng-if="!$ctrl.rep.empty"><thead><tr><th ng-repeat="c in $ctrl.rep.columns">{{c.title}}</th></tr></thead><tbody>' +
      '<tr ng-repeat="r in $ctrl.rep.rows"><td ng-repeat="c in $ctrl.rep.columns">{{r[c.key]}}</td></tr></tbody></table></div></section>',
    controller: ['Api', '$window', function (Api, $window) {
      var ctrl = this; ctrl.q = {};
      Api.get('/reports').then(function (l) { ctrl.list = l; }, function (e) { ctrl.error = e.message; });
      ctrl.run = function () {
        ctrl.error = null; ctrl.rep = null;
        Api.get('/reports/' + ctrl.id, ctrl.q).then(function (r) { ctrl.rep = r; }, function (e) { ctrl.error = e.message; });
      };
      ctrl.csv = function () { Api.download(Api.csvUrl('/reports/' + ctrl.id + '/csv', ctrl.q), ctrl.id + '.csv'); };
      ctrl.print = function () { $window.print(); };
    }]
  });
}());
