'use strict';
// Password hashing (PBKDF2-SHA256, per-user random salt), session tokens and permission catalogue.
var crypto = require('crypto');

function newSalt() { return crypto.randomBytes(16).toString('hex'); }
function hashPassword(password, salt, iterations) {
  return crypto.pbkdf2Sync(String(password), salt, iterations, 32, 'sha256').toString('hex');
}
function verifyPassword(password, salt, iterations, expectedHex) {
  var actual = Buffer.from(hashPassword(password, salt, iterations), 'hex');
  var expected = Buffer.from(expectedHex, 'hex');
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}
function newToken() { return crypto.randomBytes(24).toString('hex'); }

// Password policy: 10+ chars, upper, lower, digit.
function passwordProblem(pw) {
  if (typeof pw !== 'string' || pw.length < 10) { return 'Password must be at least 10 characters'; }
  if (!/[a-z]/.test(pw) || !/[A-Z]/.test(pw) || !/[0-9]/.test(pw)) { return 'Password needs upper case, lower case and a digit'; }
  return null;
}
// Random demo password generated at seed time; printed once, never committed.
function randomPassword() {
  return 'Cc' + crypto.randomBytes(6).toString('hex') + '9x';
}

var PERMISSIONS = {
  'patient.read': 'View patients', 'patient.write': 'Create/edit patients',
  'appointment.read': 'View appointments', 'appointment.write': 'Schedule/change appointments',
  'clinical.read': 'View clinical records', 'clinical.write': 'Document encounters, allergies, sign notes',
  'rx.write': 'Prescribe medication', 'lab.order': 'Order labs', 'lab.result': 'Enter lab results', 'lab.review': 'Review lab results',
  'billing.read': 'View invoices and claims', 'billing.write': 'Post payments, submit claims',
  'billing.refund': 'Approve refunds', 'document.read': 'View documents', 'document.write': 'Add documents/letters',
  'task.write': 'Manage tasks', 'report.read': 'Run reports', 'admin.users': 'Manage users',
  'admin.config': 'Manage configuration', 'audit.read': 'Search audit and logs', 'job.run': 'Run batch jobs'
};
var ROLE_GRANTS = {
  admin: ['patient.read', 'admin.users', 'admin.config', 'audit.read', 'job.run', 'report.read', 'task.write', 'document.read'],
  physician: ['patient.read', 'patient.write', 'appointment.read', 'appointment.write', 'clinical.read', 'clinical.write', 'rx.write',
    'lab.order', 'lab.review', 'document.read', 'document.write', 'task.write', 'report.read'],
  nurse: ['patient.read', 'appointment.read', 'clinical.read', 'clinical.write', 'lab.order', 'lab.result', 'document.read', 'task.write'],
  frontdesk: ['patient.read', 'patient.write', 'appointment.read', 'appointment.write', 'document.read', 'document.write', 'task.write'],
  billing: ['patient.read', 'billing.read', 'billing.write', 'report.read', 'task.write', 'document.read'],
  billing_manager: ['patient.read', 'billing.read', 'billing.write', 'billing.refund', 'report.read', 'task.write', 'job.run', 'audit.read', 'document.read']
};
var ROLE_DESCRIPTIONS = {
  admin: 'System administrator (no clinical data)', physician: 'Physician / prescriber', nurse: 'Nurse / lab technician',
  frontdesk: 'Front desk and scheduling', billing: 'Billing clerk', billing_manager: 'Billing manager (approvals)'
};

module.exports = {
  newSalt: newSalt, hashPassword: hashPassword, verifyPassword: verifyPassword, newToken: newToken,
  passwordProblem: passwordProblem, randomPassword: randomPassword,
  PERMISSIONS: PERMISSIONS, ROLE_GRANTS: ROLE_GRANTS, ROLE_DESCRIPTIONS: ROLE_DESCRIPTIONS
};
