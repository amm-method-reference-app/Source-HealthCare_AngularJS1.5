# Install, operations, troubleshooting, backup, network

## Install
1. Node.js (developed on v20.20.2) and npm.
2. `npm install` in the project folder.
3. `scripts\env-check.js` (run with `node`) lists module versions, bind address, DB path and Chrome path.
4. `scripts\init-db.bat` creates the demo DB. It refuses if the target already holds data. Passwords are random and written to `data\demo-accounts.txt` (git-ignored); change them on first login.

## Configuration
`config\config.template.json` holds defaults. Copy to `config\config.json` (git-ignored) to override. Env overrides: `CARE_CONFIG`, `CARE_DB`, `CARE_PORT`, `CARE_HOST`. Host must be loopback or the server will not start.

## Operations
- Start: `scripts\start.bat`. Stop: `scripts\stop.bat [port]` (ends only the PID listening on 127.0.0.1:port).
- Logs: `logs\careconnect.log`. Audit trail: Admin > Audit in the app.
- Batch jobs (appointment-reminders, missed-appointments, abnormal-lab-review, overdue-invoices, session-cleanup) run on a 60-second scheduler tick and can be run from the Admin screen; runs are in `job_runs`.
- Reset: `scripts\reset-db.bat` - verifies demo marker and loopback, then requires typing `DELETE DEMO DATABASE`.

## Backup / restore
- `scripts\backup.bat` copies the DB to `backups\careconnect-<time>.sqlite` and verifies the copy opens and has the demo marker (run on this machine: 121 patients verified).
- `scripts\restore.bat <file>` (stop the server first). It rejects files without the demo marker and keeps the replaced DB as `.before-restore`. **Restore has not been executed in a recorded run.**

## Troubleshooting
| Symptom | Cause / fix |
|---|---|
| Server exits at start naming the marker | DB is not the labelled demo DB; use `init-db` or a correct `CARE_DB` |
| Server exits naming host | Config host is not loopback |
| `EADDRINUSE` | Port 8085 in use; `stop.bat` or set `CARE_PORT` |
| `EPERM` on save (Windows) | Antivirus/indexer lock; persist retries 8 times, then errors |
| Karma cannot find Chrome | Set `CHROME_BIN` |
| Account locked | 5 failures lock for 15 min; wait or reseed |

## Network / firewall
Inbound: none from other hosts (127.0.0.1:8085 only). Outbound: none at run time. Only `npm install` needs the npm registry (HTTPS 443).
