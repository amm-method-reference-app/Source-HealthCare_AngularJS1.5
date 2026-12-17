(function () {
  'use strict';
  angular.module('careApp').component('careEncounter', {
    template:
      '<section class="card"><div class="error" ng-if="$ctrl.error">{{$ctrl.error}}</div>' +
      '<div ng-if="$ctrl.e"><h1>Encounter #{{$ctrl.e.id}} <small>{{$ctrl.e.status}}</small></h1>' +
      '<p><a ng-href="#/patients/{{$ctrl.e.patientId}}">{{$ctrl.e.patient}}</a> ({{$ctrl.e.mrn}}) &middot; {{$ctrl.e.provider}} &middot; {{$ctrl.e.startedAt | dt}}</p>' +
      '<form ng-submit="$ctrl.saveNotes()"><div class="grid">' +
      '<label>Subjective <textarea ng-model="$ctrl.e.subjective" ng-disabled="$ctrl.locked()" maxlength="4000"></textarea></label>' +
      '<label>Objective <textarea ng-model="$ctrl.e.objective" ng-disabled="$ctrl.locked()" maxlength="4000"></textarea></label>' +
      '<label>Assessment <textarea ng-model="$ctrl.e.assessment" ng-disabled="$ctrl.locked()" maxlength="4000"></textarea></label>' +
      '<label>Plan <textarea ng-model="$ctrl.e.plan" ng-disabled="$ctrl.locked()" maxlength="4000"></textarea></label></div>' +
      '<button type="submit" ng-if="!$ctrl.locked()" ng-disabled="$ctrl.busy">Save notes</button></form>' +
      '<h2>Diagnoses</h2><p class="empty" ng-if="!$ctrl.e.diagnoses.length">None added.</p>' +
      '<ul><li ng-repeat="d in $ctrl.e.diagnoses">{{d.code}} - {{d.description}}</li></ul>' +
      '<form class="row" ng-if="!$ctrl.locked()" ng-submit="$ctrl.addDx()"><label>ICD-10 <select ng-model="$ctrl.dx"><option ng-repeat="c in $ctrl.icd" value="{{c.code}}">{{c.code}} {{c.description}}</option></select></label><button type="submit" ng-disabled="!$ctrl.dx">Add</button></form>' +
      '<h2>Procedures</h2><p class="empty" ng-if="!$ctrl.e.procedures.length">None added.</p>' +
      '<ul><li ng-repeat="p in $ctrl.e.procedures">{{p.code}} {{p.description}} x{{p.units}} - {{p.feeCents * p.units | cents}}</li></ul>' +
      '<form class="row" ng-if="!$ctrl.locked()" ng-submit="$ctrl.addProc()"><label>CPT <select ng-model="$ctrl.cpt"><option ng-repeat="c in $ctrl.cptList" value="{{c.code}}">{{c.code}} {{c.description}} ({{c.feeCents | cents}})</option></select></label>' +
      '<label>Units <input type="number" min="1" max="20" ng-model="$ctrl.units"></label><button type="submit" ng-disabled="!$ctrl.cpt">Add</button></form>' +
      '<h2>Orders</h2><p><a class="btn secondary" ng-href="#/prescribe?patient={{$ctrl.e.patientId}}" ng-if="$ctrl.canRx">Prescribe</a> <a class="btn secondary" ng-href="#/labs?patient={{$ctrl.e.patientId}}">Order labs</a></p>' +
      '<p ng-if="!$ctrl.locked()"><button type="button" ng-click="$ctrl.sign()" ng-disabled="$ctrl.busy">Sign encounter</button> <span class="muted">Signing locks the note and creates an invoice from the procedures.</span></p>' +
      '<p ng-if="$ctrl.e.invoiceId">Invoice created: <a ng-href="#/billing/{{$ctrl.e.invoiceId}}">view</a></p></div></section>',
    controller: ['Api', 'Session', 'Flash', '$routeParams', function (Api, Session, Flash, $routeParams) {
      var ctrl = this;
      ctrl.units = 1; ctrl.canRx = Session.can('rx.write');
      ctrl.locked = function () { return !ctrl.e || ctrl.e.status === 'signed' || !Session.can('clinical.write'); };
      function load() { Api.get('/encounters/' + $routeParams.id).then(function (e) { ctrl.e = e; }, function (x) { ctrl.error = x.message; }); }
      function wrap(p, ok) { ctrl.busy = true; return p.then(function (r) { if (ok) { Flash.info(ok); } load(); return r; }, function (x) { Flash.error(x.message); }).finally(function () { ctrl.busy = false; }); }
      ctrl.saveNotes = function () { wrap(Api.put('/encounters/' + ctrl.e.id + '/notes', ctrl.e), 'Notes saved.'); };
      ctrl.addDx = function () { wrap(Api.post('/encounters/' + ctrl.e.id + '/diagnoses', { code: ctrl.dx })); };
      ctrl.addProc = function () { wrap(Api.post('/encounters/' + ctrl.e.id + '/procedures', { code: ctrl.cpt, units: ctrl.units })); };
      ctrl.sign = function () { wrap(Api.post('/encounters/' + ctrl.e.id + '/sign'), 'Encounter signed.'); };
      Api.get('/lookups/icd').then(function (l) { ctrl.icd = l; }, angular.noop);
      Api.get('/lookups/cpt').then(function (l) { ctrl.cptList = l; }, angular.noop);
      load();
    }]
  });
}());
