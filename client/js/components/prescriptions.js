(function () {
  'use strict';
  angular.module('careApp').component('carePrescribe', {
    template:
      '<section class="card"><h1>Prescribe</h1>' +
      '<form name="f" ng-submit="$ctrl.submit()" novalidate><div class="grid">' +
      '<label>Patient MRN <input ng-model="$ctrl.mrn" ng-blur="$ctrl.findPatient()" required placeholder="MRN100001"></label>' +
      '<label>Patient <input ng-model="$ctrl.patientName" disabled></label>' +
      '<label>Medication <select ng-model="$ctrl.rx.medicationId" ng-change="$ctrl.preview()" required><option ng-repeat="m in $ctrl.meds" value="{{m.id}}">{{m.name}}{{m.controlled ? " (controlled)" : ""}}</option></select></label>' +
      '<label>Dose (mg) <input type="number" ng-model="$ctrl.rx.doseMg" ng-change="$ctrl.preview()" min="1" required></label>' +
      '<label>Times per day <input type="number" ng-model="$ctrl.rx.perDay" ng-change="$ctrl.preview()" min="1" max="6" required></label>' +
      '<label>Days supply <input type="number" ng-model="$ctrl.rx.daysSupply" min="1" max="365" required></label>' +
      '<label>Refills <input type="number" ng-model="$ctrl.rx.refills" min="0" max="12"></label></div>' +
      '<div class="error" ng-repeat="b in $ctrl.check.blocking">BLOCKED: {{b}}</div>' +
      '<div class="warn" ng-repeat="w in $ctrl.check.warnings">{{w}}</div>' +
      '<label ng-if="$ctrl.check.warnings.length">Override reason (required for warnings) <input ng-model="$ctrl.rx.overrideReason"></label>' +
      '<div class="error" ng-if="$ctrl.error">{{$ctrl.error}}</div>' +
      '<button type="submit" ng-disabled="f.$invalid || $ctrl.check.blocking.length || !$ctrl.rx.patientId || $ctrl.busy">Prescribe</button></form>' +
      '<h2 ng-if="$ctrl.history.length">Existing prescriptions</h2>' +
      '<ul><li ng-repeat="h in $ctrl.history">{{h.medication}} {{h.doseMg}} mg x{{h.perDay}}/day - {{h.status}}</li></ul></section>',
    controller: ['Api', 'Flash', '$location', function (Api, Flash, $location) {
      var ctrl = this;
      var pre = $location.search().patient;
      ctrl.rx = { perDay: 1, daysSupply: 30, refills: 0 }; ctrl.check = { blocking: [], warnings: [] };
      Api.get('/medications').then(function (m) { ctrl.meds = m; }, angular.noop);
      function setPatient(p) {
        ctrl.rx.patientId = p ? p.id : null; ctrl.mrn = p ? p.mrn : ctrl.mrn;
        ctrl.patientName = p ? p.lastName + ', ' + p.firstName : 'Not found';
        if (p) { Api.get('/patients/' + p.id + '/prescriptions').then(function (h) { ctrl.history = h; }, angular.noop); }
        ctrl.preview();
      }
      ctrl.findPatient = function () {
        if (!ctrl.mrn) { return; }
        Api.get('/patients', { mrn: ctrl.mrn }).then(function (r) { setPatient(r.items[0]); }, function (e) { ctrl.error = e.message; });
      };
      if (pre) { Api.get('/patients/' + pre).then(setPatient, angular.noop); }
      ctrl.preview = function () {
        var r = ctrl.rx;
        if (!r.patientId || !r.medicationId || !r.doseMg || !r.perDay) { return; }
        Api.get('/prescriptions/check', { patientId: r.patientId, medicationId: r.medicationId, doseMg: r.doseMg, perDay: r.perDay })
          .then(function (c) { ctrl.check = c; }, function (e) { ctrl.error = e.message; });
      };
      ctrl.submit = function () {
        if (ctrl.busy) { return; }
        ctrl.busy = true; ctrl.error = null;
        Api.post('/prescriptions', ctrl.rx).then(function () {
          Flash.info('Prescription saved.'); $location.path('/patients/' + ctrl.rx.patientId);
        }, function (e) { ctrl.error = e.message; }).finally(function () { ctrl.busy = false; });
      };
    }]
  });
}());
