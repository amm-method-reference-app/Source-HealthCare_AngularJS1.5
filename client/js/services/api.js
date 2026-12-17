(function () {
  'use strict';
  // Thin wrapper over $http. Every method returns a promise of the response body; errors become
  // { status, code, message } so screens can show safe messages and the shell can track connectivity.
  angular.module('careApp').factory('Api', ['$http', '$q', 'Session', function ($http, $q, Session) {
    function unwrap(p) {
      return p.then(function (r) { Session.online = true; return r.data; }, function (r) {
        var body = r.data && r.data.error ? r.data.error : null;
        var err = {
          status: r.status,
          code: body ? body.code : 'NETWORK',
          message: body ? body.message : (r.status <= 0 ? 'The server is unavailable. Check that CareConnect is running and try again.' : 'Unexpected error (' + r.status + ')')
        };
        return $q.reject(err); // not `throw`: AngularJS 1.5 would also report a throw to $exceptionHandler
      });
    }
    function qs(params) { return { params: params || {} }; }
    return {
      get: function (url, params) { return unwrap($http.get('/api' + url, qs(params))); },
      post: function (url, body, params) { return unwrap($http.post('/api' + url, body || {}, qs(params))); },
      put: function (url, body) { return unwrap($http.put('/api' + url, body || {})); },
      del: function (url) { return unwrap($http.delete('/api' + url)); },
      csvUrl: function (url, params) {
        var q = Object.keys(params || {}).filter(function (k) { return params[k]; }).map(function (k) { return k + '=' + encodeURIComponent(params[k]); }).join('&');
        return '/api' + url + (q ? '?' + q : '');
      },
      // download with the auth header, then hand the blob to the browser
      download: function (url, filename) {
        return $http.get(url, { responseType: 'blob', headers: { Accept: 'text/csv' } }).then(function (r) {
          var blob = new Blob([r.data], { type: 'text/csv' });
          var a = document.createElement('a');
          a.href = URL.createObjectURL(blob); a.download = filename;
          document.body.appendChild(a); a.click(); document.body.removeChild(a);
        });
      }
    };
  }]);
}());
