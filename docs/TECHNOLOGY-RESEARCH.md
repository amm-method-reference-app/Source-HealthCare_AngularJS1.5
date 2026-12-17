# Technology and era research

Target era: AngularJS 1.4-1.5 (2015-2016), chosen by the user.

| Package | Version | npm release date (registry) |
|---|---|---|
| angular, angular-route, angular-mocks | 1.5.8 | 2016-07-22 |
| express | 4.13.4 | 2016-01-22 |
| body-parser | 1.14.2 (pinned) | from registry |
| karma / karma-jasmine / jasmine-core | 0.13.22 / 0.3.8 / 2.4.1 | from registry |
| sql.js | 0.5.0 | npm package is from 2018 (SQLite 3.22.0) - **deviation from era** |

**Sources:** `npm view <pkg> time` against the npm registry; a partial fetch of the AngularJS CHANGELOG that covered only 1.8.3 to 1.6.10 and so did *not* confirm 1.4/1.5 notes.
**Limitation:** the web search tool failed (HTTP 400 from its backend), so no broader web research was done.
**Why sql.js:** native sqlite3 of that era is unlikely to compile on Node 20.
**Runtime:** Node 20.20.2 was used. The historical Node 4/6 profile was not tested.
