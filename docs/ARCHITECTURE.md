# Architecture

```
Browser (AngularJS 1.5, ngRoute, components)
   |  JSON + Bearer token  (127.0.0.1:8085)
Express app  server/app.js  -> static client + /api (server/api.js route() wrapper)
   |  auth.authorize(ctx, permission) in each service
Services: auth, patients, appointments, clinical, billing, labs, admin, workflow, audit
   |  transactions (BEGIN/COMMIT/ROLLBACK, nested join)
sql.js SQLite in memory -> persisted by temp file + rename   data/careconnect-demo.sqlite
Batch jobs (server/jobs/batch.js) on a 60 s tick -> job_runs + audit_log
```
Security: PBKDF2-SHA256 per-user salt, sliding 20-minute sessions, lockout, first-login password change, role/permission matrix, money in integer cents, refunds >= 50000 cents need a second approver.
