# CareConnect - AngularJS 1.5 sample (Health Care)

A **non-production training application** for a small clinic: patients, appointments, encounters (SOAP notes), prescriptions with safety checks, labs, billing/claims/payments/refunds, documents, tasks, reports, audit log and batch jobs. **All data is synthetic.** The server binds to loopback only.

Era profile: AngularJS 1.5.8 (2016-style: `.component()`, ngRoute, controllerAs), Express 4.13.4, SQLite via sql.js 0.5.0.

## What has and has not been run (read first)
| Item | Status |
|---|---|
| Server tests (Jasmine 2.4.1) | **Run: 62 specs, 0 failures** (Node v20.20.2, Windows 11) |
| Client tests (Karma 0.13.22, headless Chrome 158) | **Run: 18 of 18 passed** |
| Browser acceptance (front desk, physician, billing flows) | **Run once, manually driven** in a headless preview browser; see `docs/TEST-AND-ACCEPTANCE.md` |
| Admin, audit, jobs, labs, documents, tasks and refund-approval screens in a browser | **Not exercised in a browser** (covered only by server tests) |
| Historical Node 4/6 runtime | **Not tested.** Only Node 20 was used |
| Target size ~10,000 lines | **Not met**: 3,929 counted lines (see `STATUS.md`) |
| Token usage and elapsed time | **Unavailable** (no usage record was captured) |

## Quick start (Windows)
```
npm install
scripts\init-db.bat        # creates data\careconnect-demo.sqlite and data\demo-accounts.txt (random passwords, git-ignored)
scripts\start.bat          # http://127.0.0.1:8085/
```
Log in with an account from `data\demo-accounts.txt`; you must change the password on first login (10+ chars, upper, lower, digit).

## Tests
```
npm run test:server
npm run test:client        # needs Chrome (set CHROME_BIN if not at the default path)
```

## Scripts
`init-db`, `start`, `stop`, `reset-db` (checks demo marker and loopback, requires typing `DELETE DEMO DATABASE`), `backup`, `restore`, `test` (`.bat`), `env-check.js`, `loc.js`.

## Docs
`STATUS.md`, `docs/INSTALL-OPS.md`, `docs/TECHNOLOGY-RESEARCH.md`, `docs/TEST-AND-ACCEPTANCE.md`, `docs/ARCHITECTURE.md`, `docs/project-summary.html`, `docs/token-usage-and-time.html`.

## Safety
Synthetic data only; loopback only; the server refuses to start unless the database carries the demo marker; no credentials are committed; reset/restore refuse non-demo databases.
