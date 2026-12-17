'use strict';
// Typed application errors. Each carries an HTTP status and a safe, user-displayable message.
function AppError(status, code, message, details) {
  var e = new Error(message);
  e.name = 'AppError';
  e.status = status;
  e.code = code;
  e.details = details;
  return e;
}
module.exports = {
  AppError: AppError,
  validation: function (message, details) { return AppError(400, 'VALIDATION', message, details); },
  unauthorized: function (message) { return AppError(401, 'UNAUTHORIZED', message || 'Authentication required'); },
  forbidden: function (message) { return AppError(403, 'FORBIDDEN', message || 'You do not have permission for this action'); },
  notFound: function (what) { return AppError(404, 'NOT_FOUND', (what || 'Record') + ' not found'); },
  conflict: function (message) { return AppError(409, 'CONFLICT', message); },
  locked: function (message) { return AppError(423, 'LOCKED', message); }
};
