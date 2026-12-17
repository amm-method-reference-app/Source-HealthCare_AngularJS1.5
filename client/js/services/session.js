(function () {
  'use strict';
  // Holds the signed-in user and token (sessionStorage only, cleared on tab close) and permission checks.
  angular.module('careApp').factory('Session', ['$window', function ($window) {
    var KEY = 'careconnect.session';
    var s = { token: null, user: null, mustChange: false, unread: 0, online: true };

    s.set = function (login) {
      s.token = login.token; s.user = login.user; s.mustChange = !!login.mustChange;
      $window.sessionStorage.setItem(KEY, JSON.stringify({ token: s.token, user: s.user, mustChange: s.mustChange }));
    };
    s.restore = function () {
      try {
        var saved = JSON.parse($window.sessionStorage.getItem(KEY) || 'null');
        if (saved && saved.token) { s.token = saved.token; s.user = saved.user; s.mustChange = saved.mustChange; }
      } catch (e) { s.clear(); }
    };
    s.clear = function () {
      s.token = null; s.user = null; s.mustChange = false; s.unread = 0;
      $window.sessionStorage.removeItem(KEY);
    };
    s.can = function (permission) {
      return !!(s.user && s.user.permissions && s.user.permissions.indexOf(permission) >= 0);
    };
    return s;
  }]);
}());
