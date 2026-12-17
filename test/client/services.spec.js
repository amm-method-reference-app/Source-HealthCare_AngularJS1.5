describe('client services and filters', function () {
  beforeEach(module('careApp'));
  beforeEach(inject(function ($window) { $window.sessionStorage.clear(); }));

  describe('cents filter and Money.parse', function () {
    it('formats integer cents', inject(function ($filter) {
      var f = $filter('cents');
      expect(f(123456)).toBe('$1,234.56');
      expect(f(5)).toBe('$0.05');
      expect(f(-250)).toBe('-$2.50');
      expect(f(null)).toBe('');
    }));
    it('parses plain amounts to cents and rejects junk', inject(function (Money) {
      expect(Money.parse('12.50')).toBe(1250);
      expect(Money.parse('7')).toBe(700);
      expect(Money.parse('0.5')).toBe(50);
      expect(Money.parse('1e3')).toBeNull();
      expect(Money.parse('-4')).toBeNull();
      expect(Money.parse('1.234')).toBeNull();
      expect(Money.parse('')).toBeNull();
    }));
    it('formats date-times', inject(function ($filter) {
      expect($filter('dt')('2031-03-04T10:00:00.000Z')).toBe('2031-03-04 10:00');
    }));
  });

  describe('Session', function () {
    it('stores in sessionStorage and answers permission questions', inject(function (Session, $window) {
      Session.set({ token: 't1', user: { permissions: ['patient.read'] }, mustChange: false });
      expect(Session.can('patient.read')).toBe(true);
      expect(Session.can('rx.write')).toBe(false);
      expect(JSON.parse($window.sessionStorage.getItem('careconnect.session')).token).toBe('t1');
      Session.clear();
      expect(Session.user).toBeNull();
      expect($window.sessionStorage.getItem('careconnect.session')).toBeNull();
      expect(Session.can('patient.read')).toBe(false);
    }));
    it('restores a saved session and survives corrupt storage', inject(function (Session, $window) {
      $window.sessionStorage.setItem('careconnect.session', JSON.stringify({ token: 'abc', user: { permissions: [] }, mustChange: true }));
      Session.restore();
      expect(Session.token).toBe('abc');
      expect(Session.mustChange).toBe(true);
      $window.sessionStorage.setItem('careconnect.session', '{not json');
      Session.restore();
      expect(Session.token).toBeNull();
    }));
  });

  describe('Api and AuthInterceptor', function () {
    var $httpBackend, Api, Session, $location;
    beforeEach(inject(function (_$httpBackend_, _Api_, _Session_, _$location_) {
      $httpBackend = _$httpBackend_; Api = _Api_; Session = _Session_; $location = _$location_;
      $httpBackend.whenGET(/\.html$/).respond(200, '');
    }));
    afterEach(function () { $httpBackend.verifyNoOutstandingExpectation(); });

    it('sends the bearer token on /api calls', function () {
      Session.token = 'tok';
      $httpBackend.expectGET('/api/patients', function (h) { return h.Authorization === 'Bearer tok'; }).respond({ items: [] });
      var out; Api.get('/patients').then(function (d) { out = d; });
      $httpBackend.flush();
      expect(out.items).toEqual([]);
    });
    it('maps a server error body to a safe message', function () {
      $httpBackend.expectPOST('/api/login').respond(401, { error: { code: 'UNAUTHORIZED', message: 'Invalid username or password' } });
      var err; Api.post('/login', {}).catch(function (e) { err = e; });
      $httpBackend.flush();
      expect(err.status).toBe(401);
      expect(err.message).toBe('Invalid username or password');
    });
    it('reports an unavailable server and flips the online flag', function () {
      $httpBackend.expectGET('/api/health').respond(-1, '');
      var err; Api.get('/health').catch(function (e) { err = e; });
      $httpBackend.flush();
      expect(err.code).toBe('NETWORK');
      expect(err.message).toContain('server is unavailable');
      expect(Session.online).toBe(false);
    });
    it('clears the session and goes to /login on a 401 for a signed-in user', inject(function (Flash) {
      Session.token = 'old'; Session.user = { permissions: [] };
      $httpBackend.expectGET('/api/patients').respond(401, { error: { code: 'UNAUTHORIZED', message: 'Session expired' } });
      Api.get('/patients').catch(angular.noop);
      $httpBackend.flush();
      expect(Session.token).toBeNull();
      expect($location.path()).toBe('/login');
      expect(Flash.state.error).toContain('session has ended');
    }));
  });
});

describe('route guards', function () {
  beforeEach(module('careApp'));
  var $route, $location, $rootScope, Session;
  beforeEach(inject(function (_$route_, _$location_, _$rootScope_, _Session_) {
    $route = _$route_; $location = _$location_; $rootScope = _$rootScope_; Session = _Session_;
    Session.clear();
  }));
  function go(path) { $location.path(path); $rootScope.$digest(); }

  it('sends anonymous users to the login page', function () {
    go('/patients');
    expect($location.path()).toBe('/login');
  });
  it('forces a password change before anything else', function () {
    Session.set({ token: 't', user: { permissions: ['patient.read'] }, mustChange: true });
    go('/patients');
    expect($location.path()).toBe('/password');
  });
  it('bounces users lacking the permission to the dashboard', function () {
    Session.set({ token: 't', user: { permissions: ['patient.read'] }, mustChange: false });
    go('/admin/users');
    expect($location.path()).toBe('/dashboard');
  });
  it('lets a permitted user in', function () {
    Session.set({ token: 't', user: { permissions: ['patient.read'] }, mustChange: false });
    go('/patients');
    expect($location.path()).toBe('/patients');
  });
});

describe('ShellController menu', function () {
  beforeEach(module('careApp'));
  it('shows only the menu items a role may use', inject(function ($controller, Session) {
    Session.set({ token: 't', user: { permissions: ['patient.read', 'billing.read'] }, mustChange: false });
    var shell = $controller('ShellController');
    var labels = shell.menu().map(function (m) { return m.label; });
    expect(labels).toEqual(['Dashboard', 'Patients', 'Billing']);
  }));
});
