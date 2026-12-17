(function () {
  'use strict';
  angular.module('careApp').component('careDashboard', {
    template:
      '<section class="card"><h1>Welcome, {{$ctrl.data.user}}</h1>' +
      '<p class="muted">{{$ctrl.data.today}} &middot; database {{$ctrl.data.database}}</p>' +
      '<div class="tiles">' +
      '<a class="tile" ng-if="$ctrl.data.appointmentsToday !== undefined" href="#/appointments"><b>{{$ctrl.data.appointmentsToday}}</b>Appointments today</a>' +
      '<a class="tile" ng-if="$ctrl.data.patients !== undefined" href="#/patients"><b>{{$ctrl.data.patients}}</b>Active patients</a>' +
      '<a class="tile" ng-if="$ctrl.data.labsToReview !== undefined" href="#/lab-review"><b>{{$ctrl.data.labsToReview}}</b>Labs to review</a>' +
      '<a class="tile" ng-if="$ctrl.data.overdueInvoices !== undefined" href="#/billing"><b>{{$ctrl.data.overdueInvoices}}</b>Overdue invoices</a>' +
      '<a class="tile" href="#/tasks"><b>{{$ctrl.data.openTasks}}</b>Open tasks</a>' +
      '<a class="tile" href="#/notifications"><b>{{$ctrl.data.unreadNotifications}}</b>Unread notifications</a>' +
      '</div><div class="error" ng-if="$ctrl.error">{{$ctrl.error}}</div></section>',
    controller: ['Api', function (Api) {
      var ctrl = this;
      ctrl.data = {};
      Api.get('/dashboard').then(function (d) { ctrl.data = d; }, function (e) { ctrl.error = e.message; });
    }]
  });
}());
