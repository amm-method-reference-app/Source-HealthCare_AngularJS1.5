(function () {
  'use strict';
  // Transient banner messages shown under the top bar.
  angular.module('careApp').factory('Flash', ['$timeout', function ($timeout) {
    var f = { error: null, info: null }, timer;
    function show(kind, msg) {
      f.error = f.info = null; f[kind] = msg;
      if (timer) { $timeout.cancel(timer); }
      timer = $timeout(function () { f[kind] = null; }, 8000);
    }
    f.error = null;
    f.setError = function (m) { show('error', m); };
    f.setInfo = function (m) { show('info', m); };
    f.clear = function () { f.error = f.info = null; };
    // convenience used by other services: Flash.error(msg) as a function would clash with the property, so wrap
    var api = { state: f };
    api.error = f.setError; api.info = f.setInfo; api.clear = f.clear;
    return api;
  }]);
}());
