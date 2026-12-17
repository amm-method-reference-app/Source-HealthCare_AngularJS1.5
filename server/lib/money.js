'use strict';
// Money is always integer cents. Never use floating point for stored amounts.
var errors = require('./errors');

function toCents(value, label) {
  if (typeof value === 'number' && isFinite(value) && Math.floor(value) === value) { return value; }
  throw errors.validation((label || 'Amount') + ' must be a whole number of cents');
}
function positiveCents(value, label) {
  var c = toCents(value, label);
  if (c <= 0) { throw errors.validation((label || 'Amount') + ' must be greater than zero'); }
  return c;
}
function format(cents) {
  var neg = cents < 0;
  var abs = Math.abs(cents);
  var dollars = Math.floor(abs / 100);
  var rem = abs % 100;
  return (neg ? '-' : '') + '$' + String(dollars).replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + (rem < 10 ? '0' : '') + rem;
}
// percent of an amount, rounded half up, integer arithmetic only
function percentOf(cents, pct) { return Math.floor((cents * pct + 50) / 100); }

module.exports = { toCents: toCents, positiveCents: positiveCents, format: format, percentOf: percentOf };
