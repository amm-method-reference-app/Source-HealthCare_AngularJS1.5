(function () {
  'use strict';
  // Top-level controller: role-based menu, sign-out, notification count, connection status.
  angular.module('careApp').controller('ShellController', ['$location', '$interval', 'Session', 'Flash', 'Api',
    function ($location, $interval, Session, Flash, Api) {
      var vm = this;
      vm.session = Session;
      vm.flash = Flash.state;
      vm.online = true;

      var ITEMS = [
        { label: 'Dashboard', path: '/dashboard', permission: null },
        { label: 'Patients', path: '/patients', permission: 'patient.read' },
        { label: 'Schedule', path: '/appointments', permission: 'appointment.read' },
        { label: 'Prescribe', path: '/prescribe', permission: 'rx.write' },
        { label: 'Labs', path: '/labs', permission: 'lab.order' },
        { label: 'Lab review', path: '/lab-review', permission: 'lab.review' },
        { label: 'Billing', path: '/billing', permission: 'billing.read' },
        { label: 'Refunds', path: '/refunds', permission: 'billing.refund' },
        { label: 'Tasks', path: '/tasks', permission: 'task.write' },
        { label: 'Reports', path: '/reports', permission: 'report.read' },
        { label: 'Users', path: '/admin/users', permission: 'admin.users' },
        { label: 'Settings', path: '/admin/settings', permission: 'admin.config' },
        { label: 'Audit', path: '/admin/audit', permission: 'audit.read' },
        { label: 'Jobs', path: '/admin/jobs', permission: 'audit.read' }
      ];
      vm.menu = function () {
        return ITEMS.filter(function (i) { return !i.permission || Session.can(i.permission); });
      };
      vm.isActive = function (path) { return $location.path().indexOf(path) === 0; };
      vm.logout = function () {
        Api.post('/logout').finally(function () {
          Session.clear(); $location.path('/login');
        });
      };

      // heartbeat: updates connection indicator and unread notification count
      function beat() {
        vm.online = Session.online;
        if (!Session.user) { return; }
        Api.get('/notifications').then(function (list) {
          Session.unread = list.filter(function (n) { return !n.isRead; }).length;
        }, angular.noop);
      }
      $interval(beat, 30000);
    }]);
}());
