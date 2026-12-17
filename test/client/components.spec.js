describe('login and prescribe components', function () {
  beforeEach(module('careApp'));
  var $componentController, $httpBackend, Session, $location;
  beforeEach(inject(function (_$componentController_, _$httpBackend_, _Session_, _$location_) {
    $componentController = _$componentController_; $httpBackend = _$httpBackend_; Session = _Session_; $location = _$location_;
    $httpBackend.whenGET(/\.html$/).respond(200, '');
    Session.clear();
  }));

  it('login stores the session and routes to the password page when a change is forced', function () {
    var c = $componentController('careLogin');
    c.username = 'dr.rennick'; c.password = 'x';
    $httpBackend.expectPOST('/api/login', { username: 'dr.rennick', password: 'x' })
      .respond({ token: 'T', user: { fullName: 'Dr', permissions: [] }, mustChange: true });
    c.submit();
    expect(c.busy).toBe(true);
    c.submit(); // duplicate submit is ignored: no second request expected
    $httpBackend.flush();
    expect(Session.token).toBe('T');
    expect($location.path()).toBe('/password');
    expect(c.busy).toBe(false);
  });
  it('login shows the server message and clears the password on failure', function () {
    var c = $componentController('careLogin');
    c.username = 'a'; c.password = 'bad';
    $httpBackend.expectPOST('/api/login').respond(401, { error: { code: 'UNAUTHORIZED', message: 'Invalid username or password' } });
    c.submit(); $httpBackend.flush();
    expect(c.error).toBe('Invalid username or password');
    expect(c.password).toBe('');
  });
  it('password form rejects mismatched entries without calling the server', function () {
    Session.set({ token: 't', user: { permissions: [] }, mustChange: true });
    var c = $componentController('carePassword');
    c.oldPassword = 'a'; c.newPassword = 'BrandNewPass1'; c.repeat = 'different';
    c.submit();
    expect(c.error).toBe('The new passwords do not match');
    $httpBackend.verifyNoOutstandingRequest();
  });
  it('prescribe surfaces blocking checks from the server', function () {
    Session.set({ token: 't', user: { permissions: ['rx.write'] }, mustChange: false });
    $httpBackend.expectGET('/api/medications').respond([{ id: 1, name: 'Lisinopril' }]);
    var c = $componentController('carePrescribe');
    $httpBackend.flush();
    c.rx.patientId = 5; c.rx.medicationId = '1'; c.rx.doseMg = 90; c.rx.perDay = 1;
    $httpBackend.expectGET(/\/api\/prescriptions\/check\?.*doseMg=90/).respond({ blocking: ['Daily dose 90 mg exceeds the maximum of 80 mg'], warnings: [] });
    c.preview(); $httpBackend.flush();
    expect(c.check.blocking.length).toBe(1);
  });
});
