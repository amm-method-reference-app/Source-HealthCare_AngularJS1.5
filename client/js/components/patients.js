(function () {
  'use strict';
  var app = angular.module('careApp');

  app.component('carePatientSearch', {
    template:
      '<section class="card"><h1>Patients</h1>' +
      '<form class="row" ng-submit="$ctrl.search()">' +
      '<label>Name <input ng-model="$ctrl.q.name" placeholder="last or first name"></label>' +
      '<label>MRN <input ng-model="$ctrl.q.mrn" placeholder="MRN100001"></label>' +
      '<label>Date of birth <input ng-model="$ctrl.q.dob" placeholder="YYYY-MM-DD"></label>' +
      '<button type="submit" ng-disabled="$ctrl.busy">Search</button>' +
      '<a class="btn" ng-if="$ctrl.canWrite" href="#/patients/new">New patient</a></form>' +
      '<div class="error" ng-if="$ctrl.error">{{$ctrl.error}}</div>' +
      '<table ng-if="$ctrl.result.items.length"><thead><tr><th>MRN</th><th>Name</th><th>DOB</th><th>Sex</th><th>Status</th></tr></thead><tbody>' +
      '<tr ng-repeat="p in $ctrl.result.items"><td><a ng-href="#/patients/{{p.id}}">{{p.mrn}}</a></td><td>{{p.lastName}}, {{p.firstName}}</td><td>{{p.dob}}</td><td>{{p.sex}}</td><td>{{p.status}}</td></tr></tbody></table>' +
      '<p class="muted" ng-if="$ctrl.result.truncated">Showing the first {{$ctrl.result.limit}} matches. Narrow your search.</p>' +
      '<p class="empty" ng-if="$ctrl.searched && !$ctrl.result.items.length && !$ctrl.error">No patients match.</p></section>',
    controller: ['Api', 'Session', function (Api, Session) {
      var ctrl = this;
      ctrl.q = {}; ctrl.canWrite = Session.can('patient.write');
      ctrl.search = function () {
        ctrl.busy = true; ctrl.error = null;
        Api.get('/patients', ctrl.q).then(function (r) { ctrl.result = r; ctrl.searched = true; },
          function (e) { ctrl.error = e.message; }).finally(function () { ctrl.busy = false; });
      };
      ctrl.search();
    }]
  });

  app.component('carePatientForm', {
    template:
      '<section class="card"><h1>{{$ctrl.id ? "Edit patient" : "New patient"}}</h1>' +
      '<form name="f" ng-submit="$ctrl.save(false)" novalidate>' +
      '<div class="grid">' +
      '<label>First name <input ng-model="$ctrl.p.firstName" required maxlength="60"></label>' +
      '<label>Last name <input ng-model="$ctrl.p.lastName" required maxlength="60"></label>' +
      '<label>Date of birth <input ng-model="$ctrl.p.dob" required placeholder="YYYY-MM-DD" pattern="\\d{4}-\\d{2}-\\d{2}"></label>' +
      '<label>Sex <select ng-model="$ctrl.p.sex" required><option value="F">F</option><option value="M">M</option><option value="X">X</option></select></label>' +
      '<label>Phone <input ng-model="$ctrl.p.phone"></label>' +
      '<label>Email <input type="email" ng-model="$ctrl.p.email"></label>' +
      '<label>Address <input ng-model="$ctrl.p.address"></label>' +
      '<label>City <input ng-model="$ctrl.p.city"></label>' +
      '<label>State <input ng-model="$ctrl.p.state" maxlength="2"></label>' +
      '<label>ZIP <input ng-model="$ctrl.p.zip" maxlength="10"></label>' +
      '<label ng-if="$ctrl.id">Status <select ng-model="$ctrl.p.status"><option>active</option><option>inactive</option><option>deceased</option></select></label>' +
      '</div>' +
      '<div class="error" ng-if="$ctrl.error">{{$ctrl.error}}</div>' +
      '<div class="warn" ng-if="$ctrl.duplicate">{{$ctrl.duplicate}} <button type="button" ng-click="$ctrl.save(true)" ng-disabled="$ctrl.busy">Create anyway</button></div>' +
      '<button type="submit" ng-disabled="f.$invalid || $ctrl.busy">Save</button> <a class="btn secondary" href="#/patients">Cancel</a>' +
      '</form></section>',
    controller: ['Api', '$routeParams', '$location', 'Flash', function (Api, $routeParams, $location, Flash) {
      var ctrl = this;
      ctrl.id = $routeParams.id; ctrl.p = { sex: 'F' };
      if (ctrl.id) { Api.get('/patients/' + ctrl.id).then(function (p) { ctrl.p = p; }, function (e) { ctrl.error = e.message; }); }
      ctrl.save = function (confirm) {
        if (ctrl.busy) { return; }
        ctrl.busy = true; ctrl.error = null; ctrl.duplicate = null;
        var req = ctrl.id ? Api.put('/patients/' + ctrl.id, ctrl.p) : Api.post('/patients', ctrl.p, confirm ? { confirm: 1 } : {});
        req.then(function (saved) {
          Flash.info('Patient ' + saved.mrn + ' saved.');
          $location.path('/patients/' + saved.id);
        }, function (e) {
          if (e.status === 409 && /duplicate/i.test(e.message)) { ctrl.duplicate = e.message; } else { ctrl.error = e.message; }
        }).finally(function () { ctrl.busy = false; });
      };
    }]
  });

  app.component('carePatientDetail', {
    template:
      '<section class="card"><div class="error" ng-if="$ctrl.error">{{$ctrl.error}}</div>' +
      '<div ng-if="$ctrl.p"><h1>{{$ctrl.p.lastName}}, {{$ctrl.p.firstName}} <small>{{$ctrl.p.mrn}}</small></h1>' +
      '<p>DOB {{$ctrl.p.dob}} &middot; {{$ctrl.p.sex}} &middot; {{$ctrl.p.status}} &middot; {{$ctrl.p.phone}} &middot; {{$ctrl.p.email}}</p>' +
      '<p><a class="btn" ng-if="$ctrl.canWrite" ng-href="#/patients/{{$ctrl.p.id}}/edit">Edit</a></p>' +
      '<h2>Allergies</h2><p class="empty" ng-if="!$ctrl.p.allergies.length">No known allergies recorded.</p>' +
      '<ul><li ng-repeat="a in $ctrl.p.allergies" class="sev-{{a.severity}}">{{a.substance}} ({{a.severity}}) {{a.reaction}} ' +
      '<button type="button" ng-if="$ctrl.canClinical" ng-click="$ctrl.removeAllergy(a)">Remove</button></li></ul>' +
      '<form class="row" ng-if="$ctrl.canClinical" ng-submit="$ctrl.addAllergy()"><label>Substance <input ng-model="$ctrl.newAllergy.substance" required></label>' +
      '<label>Class <input ng-model="$ctrl.newAllergy.allergyClass" placeholder="e.g. Penicillin"></label>' +
      '<label>Severity <select ng-model="$ctrl.newAllergy.severity"><option>mild</option><option>moderate</option><option>severe</option></select></label>' +
      '<button type="submit">Add allergy</button></form>' +
      '<h2>Insurance</h2><p class="empty" ng-if="!$ctrl.p.coverage.length">No coverage on file.</p>' +
      '<ul><li ng-repeat="c in $ctrl.p.coverage">{{c.planName}} - member {{c.memberId}} from {{c.effectiveDate}} <b ng-if="!c.active">(ended {{c.terminationDate}})</b></li></ul>' +
      '<h2>Recent activity</h2>' +
      '<h3>Appointments</h3><p class="empty" ng-if="!$ctrl.t.appointments.length">None.</p><ul><li ng-repeat="a in $ctrl.t.appointments">{{a.startAt | dt}} {{a.type}} with {{a.provider}} - {{a.status}}</li></ul>' +
      '<h3 ng-if="$ctrl.canClinical">Encounters</h3><ul><li ng-repeat="e in $ctrl.t.encounters"><a ng-href="#/encounters/{{e.id}}">{{e.startedAt | dt}}</a> {{e.status}}</li></ul>' +
      '<h3 ng-if="$ctrl.canClinical">Prescriptions</h3><ul><li ng-repeat="r in $ctrl.t.prescriptions">{{r.medication}} {{r.doseMg}} mg - {{r.status}}</li></ul>' +
      '<h3>Invoices</h3><ul><li ng-repeat="i in $ctrl.t.invoices"><a ng-href="#/billing/{{i.id}}">{{i.number}}</a> {{i.totalCents | cents}} - {{i.status}}</li></ul>' +
      '<care-documents patient-id="$ctrl.p.id"></care-documents></div></section>',
    controller: ['Api', '$routeParams', 'Session', 'Flash', function (Api, $routeParams, Session, Flash) {
      var ctrl = this;
      ctrl.canWrite = Session.can('patient.write'); ctrl.canClinical = Session.can('clinical.write');
      ctrl.newAllergy = { severity: 'mild' }; ctrl.t = {};
      function load() {
        Api.get('/patients/' + $routeParams.id).then(function (p) { ctrl.p = p; }, function (e) { ctrl.error = e.message; });
        Api.get('/patients/' + $routeParams.id + '/timeline').then(function (t) { ctrl.t = t; }, angular.noop);
      }
      ctrl.addAllergy = function () {
        Api.post('/patients/' + ctrl.p.id + '/allergies', ctrl.newAllergy).then(function () {
          ctrl.newAllergy = { severity: 'mild' }; load();
        }, function (e) { Flash.error(e.message); });
      };
      ctrl.removeAllergy = function (a) {
        Api.del('/allergies/' + a.id).then(load, function (e) { Flash.error(e.message); });
      };
      load();
    }]
  });
}());
