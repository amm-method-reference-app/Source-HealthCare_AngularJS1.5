// Karma 0.13 + Jasmine 2.4 against the real client files. Needs a Chrome/Chromium; set CHROME_BIN if not on the default path.
var path = require('path');
var fs = require('fs');
if (!process.env.CHROME_BIN) {
  ['C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].some(function (p) {
    if (fs.existsSync(p)) { process.env.CHROME_BIN = p; return true; }
    return false;
  });
}
module.exports = function (config) {
  var root = path.resolve(__dirname, '..');
  config.set({
    basePath: root,
    frameworks: ['jasmine'],
    files: [
      'node_modules/angular/angular.js',
      'node_modules/angular-route/angular-route.js',
      'node_modules/angular-mocks/angular-mocks.js',
      'client/js/app.js', 'client/js/services/*.js', 'client/js/shell.js', 'client/js/components/*.js',
      'test/client/*.spec.js'
    ],
    browsers: ['HeadlessChrome'],
    customLaunchers: {
      HeadlessChrome: { base: 'Chrome', flags: ['--headless', '--disable-gpu', '--no-sandbox', '--remote-debugging-port=9223'] }
    },
    reporters: ['dots'],
    singleRun: true,
    browserNoActivityTimeout: 60000
  });
};
