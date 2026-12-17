'use strict';
var errors = require('./errors');

function required(obj, field, label) {
  var v = obj ? obj[field] : undefined;
  if (v === undefined || v === null || String(v).trim() === '') {
    throw errors.validation((label || field) + ' is required');
  }
  return typeof v === 'string' ? v.trim() : v;
}
function maxLen(value, n, label) {
  if (value && String(value).length > n) { throw errors.validation(label + ' must be at most ' + n + ' characters'); }
  return value;
}
function isoDate(value, label) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) { throw errors.validation(label + ' must be YYYY-MM-DD'); }
  var d = new Date(value + 'T00:00:00Z');
  if (isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== value) { throw errors.validation(label + ' is not a valid date'); }
  return value;
}
function isoDateTime(value, label) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(String(value || ''))) { throw errors.validation(label + ' must be YYYY-MM-DDTHH:MM'); }
  if (isNaN(new Date(value + ':00Z').getTime())) { throw errors.validation(label + ' is not a valid date/time'); }
  return value;
}
function oneOf(value, list, label) {
  if (list.indexOf(value) < 0) { throw errors.validation(label + ' must be one of: ' + list.join(', ')); }
  return value;
}
function email(value) {
  if (value && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value)) { throw errors.validation('Email address is not valid'); }
  return value;
}
function phone(value) {
  if (value && !/^[0-9+()\-\s]{7,20}$/.test(value)) { throw errors.validation('Phone number is not valid'); }
  return value;
}
function intInRange(value, min, max, label) {
  if (typeof value !== 'number' || Math.floor(value) !== value || value < min || value > max) {
    throw errors.validation(label + ' must be a whole number between ' + min + ' and ' + max);
  }
  return value;
}
function today() { return new Date().toISOString().slice(0, 10); }

module.exports = {
  required: required, maxLen: maxLen, isoDate: isoDate, isoDateTime: isoDateTime, oneOf: oneOf,
  email: email, phone: phone, intInRange: intInRange, today: today
};
