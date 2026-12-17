(function () {
  'use strict';
  var app = angular.module('careApp');

  // Patient documents. Files are read in the browser as text and sent as JSON (txt/csv/md/pdf-as-text, 256 KB max).
  app.component('careDocuments', {
    bindings: { patientId: '<' },
    template:
      '<div class="docs"><h2>Documents</h2><p class="empty" ng-if="!$ctrl.docs.length">No documents.</p>' +
      '<ul><li ng-repeat="d in $ctrl.docs"><a href="" ng-click="$ctrl.view(d)">{{d.name}}</a> ({{d.category}}, {{d.sizeBytes}} bytes)</li></ul>' +
      '<pre class="doc-view" ng-if="$ctrl.open">{{$ctrl.open.content}}</pre>' +
      '<form class="row" ng-if="$ctrl.canWrite" ng-submit="$ctrl.add()"><label>File name <input ng-model="$ctrl.n.name" placeholder="letter.txt" required></label>' +
      '<label>Category <select ng-model="$ctrl.n.category"><option>consent</option><option>referral</option><option>lab-report</option><option>correspondence</option><option>other</option></select></label>' +
      '<label>Template <select ng-model="$ctrl.tpl" ng-change="$ctrl.useTemplate()"><option value="">(none)</option><option value="APPT-REMIND">Appointment reminder</option><option value="LAB-RESULT">Lab result notice</option><option value="BILL-DUE">Balance due notice</option></select></label>' +
      '<label>Content <textarea ng-model="$ctrl.n.content" required></textarea></label><button type="submit" ng-disabled="$ctrl.busy">Add</button></form>' +
      '<div class="error" ng-if="$ctrl.error">{{$ctrl.error}}</div></div>',
    controller: ['Api', 'Session', function (Api, Session) {
      var ctrl = this;
      var TEMPLATES = {
        'APPT-REMIND': 'Dear patient, this is a reminder of your upcoming appointment. Please call the clinic if you need to change it.',
        'LAB-RESULT': 'Dear patient, your recent laboratory results are available. Please contact the clinic to discuss them.',
        'BILL-DUE': 'Dear patient, your invoice has a balance due. Please contact billing with any questions.'
      };
      ctrl.canWrite = Session.can('document.write');
      ctrl.n = { category: 'correspondence' };
      ctrl.$onChanges = function (c) { if (c.patientId && ctrl.patientId) { load(); } };
      function load() { Api.get('/patients/' + ctrl.patientId + '/documents').then(function (d) { ctrl.docs = d; }, function (e) { ctrl.error = e.message; }); }
      ctrl.useTemplate = function () { if (ctrl.tpl) { ctrl.n.content = TEMPLATES[ctrl.tpl]; } };
      ctrl.view = function (d) { Api.get('/documents/' + d.id).then(function (x) { ctrl.open = x; }, function (e) { ctrl.error = e.message; }); };
      ctrl.add = function () {
        if (ctrl.busy) { return; }
        ctrl.busy = true; ctrl.error = null;
        Api.post('/documents', angular.extend({ patientId: ctrl.patientId }, ctrl.n)).then(function () {
          ctrl.n = { category: 'correspondence' }; ctrl.tpl = ''; load();
        }, function (e) { ctrl.error = e.message; }).finally(function () { ctrl.busy = false; });
      };
    }]
  });

  app.component('careTasks', {
    template:
      '<section class="card"><h1>My tasks</h1><div class="error" ng-if="$ctrl.error">{{$ctrl.error}}</div>' +
      '<p class="empty" ng-if="!$ctrl.items.length">No open tasks.</p>' +
      '<ul><li ng-repeat="t in $ctrl.items" class="prio-{{t.priority}}">{{t.title}} <span class="muted">{{t.mrn}} due {{t.dueDate || "none"}} ({{t.priority}})</span> <button type="button" ng-click="$ctrl.done(t)">Done</button></li></ul>' +
      '<h2>New task</h2><form class="grid" name="f" ng-submit="$ctrl.create()" novalidate>' +
      '<label>Title <input ng-model="$ctrl.n.title" required maxlength="120"></label>' +
      '<label>Assign to <select ng-model="$ctrl.n.assignedTo" required><option ng-repeat="u in $ctrl.users" value="{{u.id}}">{{u.fullName}} ({{u.role}})</option></select></label>' +
      '<label>Due <input ng-model="$ctrl.n.dueDate" placeholder="YYYY-MM-DD"></label>' +
      '<label>Priority <select ng-model="$ctrl.n.priority"><option>low</option><option>normal</option><option>high</option></select></label>' +
      '<button type="submit" ng-disabled="f.$invalid">Create</button></form></section>',
    controller: ['Api', 'Flash', function (Api, Flash) {
      var ctrl = this; ctrl.n = { priority: 'normal' };
      function load() { Api.get('/tasks').then(function (t) { ctrl.items = t; }, function (e) { ctrl.error = e.message; }); }
      Api.get('/users/lookup').then(function (u) { ctrl.users = u; }, angular.noop);
      ctrl.done = function (t) { Api.post('/tasks/' + t.id + '/complete').then(load, function (e) { Flash.error(e.message); }); };
      ctrl.create = function () {
        Api.post('/tasks', ctrl.n).then(function () { Flash.info('Task created.'); ctrl.n = { priority: 'normal' }; load(); }, function (e) { Flash.error(e.message); });
      };
      load();
    }]
  });

  app.component('careNotifications', {
    template:
      '<section class="card"><h1>Notifications</h1><p class="empty" ng-if="!$ctrl.items.length">No notifications.</p>' +
      '<ul><li ng-repeat="n in $ctrl.items" ng-class="{unread: !n.isRead}">{{n.createdAt | dt}} - {{n.message}} <button type="button" ng-if="!n.isRead" ng-click="$ctrl.read(n)">Mark read</button></li></ul></section>',
    controller: ['Api', 'Session', function (Api, Session) {
      var ctrl = this;
      function load() { Api.get('/notifications').then(function (l) { ctrl.items = l; Session.unread = l.filter(function (n) { return !n.isRead; }).length; }); }
      ctrl.read = function (n) { Api.post('/notifications/' + n.id + '/read').then(load); };
      load();
    }]
  });
}());
