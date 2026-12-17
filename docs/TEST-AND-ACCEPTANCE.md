# Tests and acceptance

## Automated (recorded runs)
- `npm run test:server`: **62 specs, 0 failures** (auth 10, seed 6, transactions 3, domain, jobs 6, http integration 13 on an ephemeral loopback port).
- `npm run test:client`: **18 of 18 passed** (HeadlessChrome 158).

## Browser acceptance (manual drive of a headless browser, one pass)
Verified: front-desk login with forced password change; dashboard counts; patient create + duplicate warning; appointment booking and overlap rejection; role guard redirects and 403s; physician prescription dose block (90 mg Lisinopril blocked, 10 mg saved); encounter notes, ICD/CPT codes, signing that creates an invoice; billing overpayment rejection and exact payment; aged-receivables CSV download (31 data rows); persistence across a server restart.
**Not verified:** admin/audit/jobs/labs/documents/tasks/refund UI; server-down UI state; Node 4/6.
Acceptance changed the demo passwords and data in the local DB; the DB can be recreated with reset-db + init-db.
