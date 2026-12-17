(function () {
  'use strict';
  var app = angular.module('careApp');

  app.component('careInvoices', {
    template:
      '<section class="card"><h1>Invoices</h1>' +
      '<form class="row" ng-submit="$ctrl.load()"><label>Status <select ng-model="$ctrl.q.status"><option value="">Any</option><option>open</option><option>overdue</option><option>paid</option><option>void</option></select></label>' +
      '<button type="submit">Filter</button></form><div class="error" ng-if="$ctrl.error">{{$ctrl.error}}</div>' +
      '<p class="empty" ng-if="!$ctrl.items.length && !$ctrl.error">No invoices.</p>' +
      '<table ng-if="$ctrl.items.length"><thead><tr><th>Number</th><th>Patient</th><th class="num">Total</th><th class="num">Insurance</th><th class="num">Paid</th><th class="num">Due</th><th>Status</th></tr></thead><tbody>' +
      '<tr ng-repeat="i in $ctrl.items"><td><a ng-href="#/billing/{{i.id}}">{{i.number}}</a></td><td>{{i.patient}}</td><td class="num">{{i.totalCents | cents}}</td><td class="num">{{i.insuranceCents | cents}}</td><td class="num">{{i.paidCents | cents}}</td><td class="num">{{i.dueCents | cents}}</td><td>{{i.status}}</td></tr></tbody></table></section>',
    controller: ['Api', function (Api) {
      var ctrl = this; ctrl.q = {};
      ctrl.load = function () { Api.get('/invoices', ctrl.q).then(function (r) { ctrl.items = r; ctrl.error = null; }, function (e) { ctrl.error = e.message; }); };
      ctrl.load();
    }]
  });

  app.component('careInvoiceDetail', {
    template:
      '<section class="card"><div class="error" ng-if="$ctrl.error">{{$ctrl.error}}</div>' +
      '<div ng-if="$ctrl.inv"><h1>{{$ctrl.inv.number}} <small>{{$ctrl.inv.status}}</small></h1>' +
      '<p>{{$ctrl.inv.patient}} &middot; issued {{$ctrl.inv.issuedDate}} &middot; due {{$ctrl.inv.dueDate}}</p>' +
      '<table><thead><tr><th>Code</th><th>Description</th><th>Units</th><th class="num">Amount</th></tr></thead><tbody>' +
      '<tr ng-repeat="l in $ctrl.inv.lines"><td>{{l.code}}</td><td>{{l.description}}</td><td>{{l.units}}</td><td class="num">{{l.amountCents | cents}}</td></tr></tbody></table>' +
      '<p>Total {{$ctrl.inv.totalCents | cents}} &middot; insurance {{$ctrl.inv.insuranceCents | cents}} &middot; paid {{$ctrl.inv.paidCents | cents}} &middot; <b>balance {{$ctrl.inv.dueCents | cents}}</b></p>' +
      '<h2>Insurance claims</h2><p class="empty" ng-if="!$ctrl.inv.claims.length">No claim.</p><ul><li ng-repeat="c in $ctrl.inv.claims">{{c.claimNumber}} - {{c.status}} ({{c.billedCents | cents}})</li></ul>' +
      '<h2>Payments</h2><p class="empty" ng-if="!$ctrl.inv.payments.length">No payments yet.</p>' +
      '<ul><li ng-repeat="p in $ctrl.inv.payments">{{p.createdAt | dt}} {{p.kind}} {{p.amountCents | cents}} by {{p.method}} - {{p.status}}</li></ul>' +
      '<form class="row" ng-if="$ctrl.canWrite && $ctrl.inv.status !== \'void\'" ng-submit="$ctrl.submit()" name="f" novalidate>' +
      '<label>Type <select ng-model="$ctrl.pay.kind"><option>payment</option><option>refund</option></select></label>' +
      '<label>Amount (USD) <input ng-model="$ctrl.amount" required placeholder="25.00"></label>' +
      '<label>Method <select ng-model="$ctrl.pay.method"><option>cash</option><option>card</option><option>check</option></select></label>' +
      '<label>Reference <input ng-model="$ctrl.pay.reference"></label>' +
      '<button type="submit" ng-disabled="f.$invalid || $ctrl.busy">Record</button></form>' +
      '<div class="error" ng-if="$ctrl.payError">{{$ctrl.payError}}</div></div></section>',
    controller: ['Api', 'Session', 'Money', 'Flash', '$routeParams', function (Api, Session, Money, Flash, $routeParams) {
      var ctrl = this;
      ctrl.canWrite = Session.can('billing.write'); ctrl.pay = { kind: 'payment', method: 'card' };
      function load() { Api.get('/invoices/' + $routeParams.id).then(function (i) { ctrl.inv = i; }, function (e) { ctrl.error = e.message; }); }
      ctrl.submit = function () {
        if (ctrl.busy) { return; }
        var cents = Money.parse(ctrl.amount);
        if (cents === null || cents <= 0) { ctrl.payError = 'Enter an amount like 25.00'; return; }
        ctrl.busy = true; ctrl.payError = null;
        Api.post('/payments', { invoiceId: ctrl.inv.id, kind: ctrl.pay.kind, amountCents: cents, method: ctrl.pay.method, reference: ctrl.pay.reference })
          .then(function (r) {
            Flash.info(r.status === 'pending_approval' ? 'Refund submitted for manager approval.' : 'Recorded.');
            ctrl.amount = ''; load();
          }, function (e) { ctrl.payError = e.message; }).finally(function () { ctrl.busy = false; });
      };
      load();
    }]
  });

  app.component('careRefunds', {
    template:
      '<section class="card"><h1>Refunds awaiting approval</h1><div class="error" ng-if="$ctrl.error">{{$ctrl.error}}</div>' +
      '<p class="empty" ng-if="!$ctrl.items.length">No pending refunds.</p>' +
      '<table ng-if="$ctrl.items.length"><thead><tr><th>Invoice</th><th class="num">Amount</th><th>Requested by</th><th></th></tr></thead><tbody>' +
      '<tr ng-repeat="r in $ctrl.items"><td><a ng-href="#/billing/{{r.invoiceId}}">{{r.number}}</a></td><td class="num">{{r.amountCents | cents}}</td><td>{{r.requestedBy}}</td>' +
      '<td><button type="button" ng-click="$ctrl.decide(r, true)">Approve</button> <button type="button" ng-click="$ctrl.decide(r, false)">Reject</button></td></tr></tbody></table></section>',
    controller: ['Api', 'Flash', function (Api, Flash) {
      var ctrl = this;
      function load() { Api.get('/refunds/pending').then(function (r) { ctrl.items = r; }, function (e) { ctrl.error = e.message; }); }
      ctrl.decide = function (r, approve) { Api.post('/refunds/' + r.id + '/decision', { approve: approve }).then(load, function (e) { Flash.error(e.message); }); };
      load();
    }]
  });
}());
