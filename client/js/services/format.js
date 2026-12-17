(function () {
  'use strict';
  // Money is integer cents everywhere; these helpers convert only at the screen edge.
  var app = angular.module('careApp');

  app.filter('cents', function () {
    return function (c) {
      if (c === null || c === undefined || c === '') { return ''; }
      var neg = c < 0, abs = Math.abs(c);
      var d = Math.floor(abs / 100), r = abs % 100;
      return (neg ? '-' : '') + '$' + String(d).replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + (r < 10 ? '0' : '') + r;
    };
  });
  app.filter('dt', function () {
    return function (s) { return s ? String(s).replace('T', ' ').slice(0, 16) : ''; };
  });
  app.factory('Money', function () {
    return {
      // "12.50" -> 1250, rejects anything that is not a plain amount with at most two decimals
      parse: function (text) {
        if (typeof text === 'number') { text = String(text); }
        if (!/^\d{1,7}(\.\d{1,2})?$/.test(String(text || '').trim())) { return null; }
        var parts = String(text).trim().split('.');
        return parseInt(parts[0], 10) * 100 + (parts[1] ? parseInt((parts[1] + '0').slice(0, 2), 10) : 0);
      }
    };
  });
}());
