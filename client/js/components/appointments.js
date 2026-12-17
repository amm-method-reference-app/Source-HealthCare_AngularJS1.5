(function () {
  'use strict';
  angular.module('careApp').component('careAppointments', {
    template:
      '<section class="card"><h1>Schedule</h1>' +
      '<form class="row" ng-submit="$ctrl.load()">' +
      '<label>Date <input ng-model="$ctrl.q.date" placeholder="YYYY-MM-DD"></label>' +
      '<label>Provider <select ng-model="$ctrl.q.providerId"><option value="">All</option><option ng-repeat="p in $ctrl.providers" value="{{p.id}}">{{p.name}}</option></select></label>' +
      '<label>Status <select ng-model="$ctrl.q.status"><option value="">Any</option><option>scheduled</option><option>checked_in</option><option>completed</option><option>cancelled</option><option>no_show</option></select></label>' +
      '<button type="submit">Show</button></form>' +
      '<div class="error" ng-if="$ctrl.error">{{$ctrl.error}}</div>' +
      '<table ng-if="$ctrl.items.length"><thead><tr><th>Time</th><th>Patient</th><th>Provider</th><th>Type</th><th>Status</th><th></th></tr></thead><tbody>' +
      '<tr ng-repeat="a in $ctrl.items"><td>{{a.startAt | dt}} ({{a.durationMin}}m)</td><td><a ng-href="#/patients/{{a.patientId}}">{{a.patient}}</a></td><td>{{a.provider}}</td><td>{{a.type}}</td><td>{{a.status}}</td>' +
      '<td ng-if="$ctrl.canWrite"><button type="button" ng-if="a.status===\'scheduled\'" ng-click="$ctrl.checkIn(a)">Check in</button> ' +
      '<button type="button" ng-if="a.status===\'checked_in\' && $ctrl.canClinical" ng-click="$ctrl.openEncounter(a)">Start visit</button> ' +
      '<button type="button" ng-if="a.status===\'scheduled\' || a.status===\'checked_in\'" ng-click="$ctrl.cancel(a)">Cancel</button></td></tr></tbody></table>' +
      '<p class="empty" ng-if="!$ctrl.items.length && !$ctrl.error">No appointments match.</p>' +
      '<h2 ng-if="$ctrl.canWrite">Book appointment</h2>' +
      '<form class="grid" ng-if="$ctrl.canWrite" name="f" ng-submit="$ctrl.book()" novalidate>' +
      '<label>Patient MRN <input ng-model="$ctrl.b.mrn" required placeholder="MRN100001"></label>' +
      '<label>Provider <select ng-model="$ctrl.b.providerId" required><option ng-repeat="p in $ctrl.providers" value="{{p.id}}">{{p.name}} ({{p.specialty}})</option></select></label>' +
      '<label>Start <input ng-model="$ctrl.b.startAt" required placeholder="YYYY-MM-DDTHH:MM"></label>' +
      '<label>Minutes <input type="number" ng-model="$ctrl.b.durationMin" min="5" max="240" required></label>' +
      '<label>Type <select ng-model="$ctrl.b.type"><option>new-patient</option><option>follow-up</option><option>procedure</option><option>telehealth</option></select></label>' +
      '<label>Reason <input ng-model="$ctrl.b.reason"></label>' +
      '<div class="error" ng-if="$ctrl.bookError">{{$ctrl.bookError}}</div>' +
      '<button type="submit" ng-disabled="f.$invalid || $ctrl.busy">Book</button></form></section>',
    controller: ['Api', 'Session', 'Flash', '$location', '$q', function (Api, Session, Flash, $location, $q) {
      var ctrl = this;
      ctrl.canWrite = Session.can('appointment.write'); ctrl.canClinical = Session.can('clinical.write');
      ctrl.q = { date: new Date().toISOString().slice(0, 10) };
      ctrl.b = { durationMin: 30, type: 'follow-up' };
      Api.get('/providers').then(function (p) { ctrl.providers = p; }, angular.noop);
      ctrl.load = function () {
        ctrl.error = null;
        Api.get('/appointments', ctrl.q).then(function (r) { ctrl.items = r.items; }, function (e) { ctrl.error = e.message; ctrl.items = []; });
      };
      function status(a, st, reason) {
        return Api.post('/appointments/' + a.id + '/status', { status: st, reason: reason }).then(ctrl.load, function (e) { Flash.error(e.message); });
      }
      ctrl.checkIn = function (a) { status(a, 'checked_in'); };
      ctrl.cancel = function (a) {
        var reason = window.prompt('Reason for cancelling?');
        if (reason) { status(a, 'cancelled', reason); }
      };
      ctrl.openEncounter = function (a) {
        Api.post('/encounters', { appointmentId: a.id }).then(function (r) { $location.path('/encounters/' + r.id); }, function (e) { Flash.error(e.message); });
      };
      ctrl.book = function () {
        if (ctrl.busy) { return; }
        ctrl.busy = true; ctrl.bookError = null;
        Api.get('/patients', { mrn: ctrl.b.mrn }).then(function (res) {
          if (!res.items.length) { return $q.reject({ message: 'No patient with that MRN' }); }
          return Api.post('/appointments', { patientId: res.items[0].id, providerId: parseInt(ctrl.b.providerId, 10), startAt: ctrl.b.startAt,
            durationMin: ctrl.b.durationMin, type: ctrl.b.type, reason: ctrl.b.reason });
        }).then(function () { Flash.info('Appointment booked.'); ctrl.q.date = ctrl.b.startAt.slice(0, 10); ctrl.load(); },
          function (e) { ctrl.bookError = e.message; }).finally(function () { ctrl.busy = false; });
      };
      ctrl.load();
    }]
  });
}());
