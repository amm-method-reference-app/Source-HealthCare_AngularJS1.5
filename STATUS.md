# Status

Measured with `node scripts\loc.js` (non-blank, non-comment-only lines; excludes node_modules, data, logs, backups, docs, package-lock.json).

| Category | Files | Code lines |
|---|---:|---:|
| Application JS: server | 24 | 1831 |
| Application JS: client | 17 | 832 |
| Test JS | 10 | 816 |
| Scripts (JS) | 5 | 142 |
| Scripts (batch) | 7 | 25 |
| SQL schema | 1 | 140 |
| JSON/config | 3 | 59 |
| HTML | 1 | 45 |
| CSS | 1 | 33 |
| Other | 1 | 6 |
| **All counted** | **70** | **3929** |

Application JS is 2663 lines and test JS is 816.

**Shortfall:** the skill's target was about 10,000 lines. This build is 3,929. Lines were not padded. Closing the gap needs more features (e.g. richer correspondence templates, more report types, more screens).

## Known gaps
- Browser acceptance covered front desk, physician and billing flows only. Admin/audit/jobs/labs/documents/tasks/refund-approval UI was not driven in a browser.
- The UI behaviour after the server is stopped was not verified.
- Seeded data has no pending refunds, so the approval queue starts empty.
- Letters/correspondence templates are minimal.
- Node 4/6 (the 2016 runtime) was not tested; sql.js 0.5.0 is a 2018 build, newer than the era.
- Web search was unavailable; version dates came from the npm registry.
- Tests emit a sql.js `writeStringToMemory` deprecation warning and a Node DEP0066 warning (harmless).
- The preview server that was started during acceptance: no LISTENING socket on 8085 remained at the last check.
