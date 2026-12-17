(function () {
  'use strict';
  var app = angular.module('careApp');

  app.component('careAdminUsers', {
    template:
      '<section class="card"><h1>Users</h1><div class="error" ng-if="$ctrl.error">{{$ctrl.error}}</div>' +
      '<table><thead><tr><th>Username</th><th>Name</th><th>Role</th><th>Active</th><th>Locked until</th><th></th></tr></thead><tbody>' +
      '<tr ng-repeat="u in $ctrl.users"><td>{{u.username}}</td><td>{{u.fullName}}</td><td>{{u.role}}</td><td>{{u.active ? "yes" : "no"}}</td><td>{{u.lockedUntil | dt}}</td>' +
      '<td><button type="button" ng-click="$ctrl.toggle(u)">{{u.active ? "Disable" : "Enable"}}</button> <button type="button" ng-if="u.lockedUntil" ng-click="$ctrl.unlock(u)">Unlock</button></td></tr></tbody></table>' +
      '<h2>New user</h2><form class="grid" name="f" ng-submit="$ctrl.create()" novalidate>' +
      '<label>Username <input ng-model="$ctrl.n.username" required pattern="[a-z][a-z0-9._-]{2,39}"></label><label>Full name <input ng-model="$ctrl.n.fullName" required></label>' +
      '<label>Role <select ng-model="$ctrl.n.role" required><option ng-repeat="r in $ctrl.roles" value="{{r.name}}">{{r.name}} - {{r.description}}</option></select></label>' +
      '<label>Initial password <input type="password" ng-model="$ctrl.n.password" required></label><button type="submit" ng-disabled="f.$invalid">Create (must change at first login)</button></form>' +
      '<h2>Roles and permissions</h2><dl><dt ng-repeat-start="r in $ctrl.roles">{{r.name}}</dt><dd ng-repeat-end>{{r.permissions.join(", ")}}</dd></dl></section>',
    controller: ['Api', 'Flash', function (Api, Flash) {
      var ctrl = this; ctrl.n = {};
      function load() { Api.get('/admin/users').then(function (u) { ctrl.users = u; }, function (e) { ctrl.error = e.message; }); }
      Api.get('/admin/roles').then(function (r) { ctrl.roles = r; }, angular.noop);
      ctrl.toggle = function (u) { Api.post('/admin/users/' + u.id + '/active', { active: !u.active }).then(load, function (e) { Flash.error(e.message); }); };
      ctrl.unlock = function (u) { Api.post('/admin/users/' + u.id + '/unlock').then(load, function (e) { Flash.error(e.message); }); };
      ctrl.create = function () {
        Api.post('/admin/users', ctrl.n).then(function () { Flash.info('User created.'); ctrl.n = {}; load(); }, function (e) { Flash.error(e.message); });
      };
      load();
    }]
  });

  app.component('careAdminSettings', {
    template:
      '<section class="card"><h1>Settings</h1><div class="error" ng-if="$ctrl.error">{{$ctrl.error}}</div>' +
      '<table><thead><tr><th>Key</th><th>Value</th><th>Description</th><th></th></tr></thead><tbody>' +
      '<tr ng-repeat="s in $ctrl.items"><td>{{s.key}}</td><td><input ng-model="s.value" maxlength="200"></td><td>{{s.description}}</td><td><button type="button" ng-click="$ctrl.save(s)">Save</button></td></tr></tbody></table></section>',
    controller: ['Api', 'Flash', function (Api, Flash) {
      var ctrl = this;
      Api.get('/admin/settings').then(function (s) { ctrl.items = s; }, function (e) { ctrl.error = e.message; });
      ctrl.save = function (s) { Api.put('/admin/settings/' + s.key, { value: s.value }).then(function () { Flash.info('Saved.'); }, function (e) { Flash.error(e.message); }); };
    }]
  });

  app.component('careAdminAudit', {
    template:
      '<section class="card"><h1>Audit and error log</h1>' +
      '<form class="row" ng-submit="$ctrl.search()"><label>User <input ng-model="$ctrl.q.username"></label><label>Action contains <input ng-model="$ctrl.q.action"></label>' +
      '<label>Outcome <select ng-model="$ctrl.q.outcome"><option value="">Any</option><option>success</option><option>denied</option><option>failure</option></select></label>' +
      '<label>From <input ng-model="$ctrl.q.from" placeholder="ISO date-time"></label><button type="submit">Search</button></form>' +
      '<div class="error" ng-if="$ctrl.error">{{$ctrl.error}}</div><p class="empty" ng-if="!$ctrl.rows.length">No audit entries match.</p>' +
      '<table ng-if="$ctrl.rows.length"><thead><tr><th>Time</th><th>User</th><th>Action</th><th>Entity</th><th>Outcome</th><th>Detail</th></tr></thead><tbody>' +
      '<tr ng-repeat="r in $ctrl.rows"><td>{{r.at | dt}}</td><td>{{r.username}}</td><td>{{r.action}}</td><td>{{r.entity}} {{r.entity_id}}</td><td>{{r.outcome}}</td><td>{{r.detail}}</td></tr></tbody></table>' +
      '<h2>Recent errors</h2><p class="empty" ng-if="!$ctrl.errors.length">No errors logged.</p><ul><li ng-repeat="e in $ctrl.errors">{{e.at | dt}} {{e.source}}: {{e.message}}</li></ul></section>',
    controller: ['Api', function (Api) {
      var ctrl = this; ctrl.q = {};
      ctrl.search = function () { ctrl.error = null; Api.get('/admin/audit', ctrl.q).then(function (r) { ctrl.rows = r; }, function (e) { ctrl.error = e.message; }); };
      Api.get('/admin/errors').then(function (e) { ctrl.errors = e; }, angular.noop);
      ctrl.search();
    }]
  });

  app.component('careAdminJobs', {
    template:
      '<section class="card"><h1>Batch jobs</h1><div class="error" ng-if="$ctrl.error">{{$ctrl.error}}</div>' +
      '<table><thead><tr><th>Job</th><th>Schedule</th><th></th></tr></thead><tbody><tr ng-repeat="j in $ctrl.d.available"><td>{{j}}</td><td>{{$ctrl.d.schedules[j] || "manual only"}}</td>' +
      '<td><button type="button" ng-if="$ctrl.canRun" ng-disabled="$ctrl.busy" ng-click="$ctrl.run(j)">Run now</button></td></tr></tbody></table>' +
      '<h2>History</h2><p class="empty" ng-if="!$ctrl.d.runs.length">No runs yet.</p>' +
      '<table ng-if="$ctrl.d.runs.length"><thead><tr><th>Job</th><th>Started</th><th>Status</th><th>Processed</th><th>By</th><th>Message</th></tr></thead><tbody>' +
      '<tr ng-repeat="r in $ctrl.d.runs"><td>{{r.job}}</td><td>{{r.started_at | dt}}</td><td>{{r.status}}</td><td>{{r.processed}}</td><td>{{r.run_by}}</td><td>{{r.message}}</td></tr></tbody></table></section>',
    controller: ['Api', 'Session', 'Flash', function (Api, Session, Flash) {
      var ctrl = this; ctrl.canRun = Session.can('job.run');
      function load() { Api.get('/admin/jobs').then(function (d) { ctrl.d = d; }, function (e) { ctrl.error = e.message; }); }
      ctrl.run = function (j) {
        ctrl.busy = true;
        Api.post('/admin/jobs/' + j + '/run').then(function (r) { Flash.info(j + ': ' + r.status + ', processed ' + r.processed); load(); },
          function (e) { Flash.error(e.message); }).finally(function () { ctrl.busy = false; });
      };
      load();
    }]
  });
}());
