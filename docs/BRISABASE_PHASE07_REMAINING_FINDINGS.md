# Phase 07 — individual remaining finding register

Baseline: 35dfbde0682ca9dfde038d488b30047f879db64b (6/6 green; SARIF artifact 18285299240, 36 findings, 22 high / 14 medium). This register enumerates each SARIF result by original rule, path and line; repeated entries at the same line are separate results. Candidate changes below are not verified by SARIF yet. No exemptions or dismissals authorized. All entries remain open.

| # | Rule | Baseline location | Review / next verification |
|---:|---|---|---|
| 1 | insufficient-password-hash | server/auth/jwt.ts:101 | HMAC is JWT signature verification, not password storage. MFA ticket input is a signed bearer; verify ticket lifetime, replay and one-time consumption. Candidate bounds JWT encoding/claims; full MFA replay remains open. |
| 2 | sql-injection | server/db/postgres.ts:62 | General query sink with parameters and dynamic SQL callers. Trace each caller; enforce identifier/literal and scope checks; never blanket approve. |
| 3 | sql-injection | server/db/databasePhase2.ts:168 | ALTER DEFAULT: grammar allowlist and no escape strings; validate literal edge cases. |
| 4 | sql-injection | server/db/databasePhase2.ts:251 | View definition uses scoped SQL gate; test cross-scope and indirect function access. |
| 5 | sql-injection | server/db/databasePhase2.ts:279 | Materialized view definition; same plus refresh and ownership. |
| 6 | sql-injection | server/db/realProjectDatabase.ts:239 | CREATE TABLE: own type map, validated identifiers/defaults; test SQL role scope. |
| 7 | sql-injection | server/db/realProjectDatabase.ts:419 | Scoped editor; candidate parameterizes limit and timeout and explicitly sets standard-conforming strings in transactions. Raw authorized SQL still needs scope proof. |
| 8 | sql-injection | server/db/realProjectDatabase.ts:462 | EXPLAIN: read-only prepared SQL, bound timeout; test cross-scope plans. |
| 9 | sql-injection | server/db/realProjectDatabase.ts:489 | Migration SQL: authorized tenant operation; verify scoped grammar and transaction permissions. |
| 10 | file-access-to-http | developer/cli/brisabase.mjs:80 | Saved operator token/config; origin bound and redirects denied. Confirm altered origin rejected and legacy re-login. |
| 11 | file-access-to-http | developer/cli/brisabase.mjs:214 | Explicit upload; origin bound. Confirm operator-selected path and target, size limits. |
| 12 | file-access-to-http | developer/cli/brisabase.mjs:220 | Explicit download using saved credentials. Verify origin and target confinement. |
| 13 | file-access-to-http | e2e/helpers/releaseAdmin.ts:107 | Test session cache to organization query. Verify test origin/cache permissions and redirect policy. |
| 14 | file-access-to-http | e2e/helpers/releaseAdmin.ts:116 | Test organization creation; same origin/cache review. |
| 15 | file-access-to-http | e2e/helpers/releaseAdmin.ts:133 | Test project listing; cached scope/token. Verify fixed fixture origin. |
| 16 | file-access-to-http | e2e/helpers/releaseAdmin.ts:133 | Separate SARIF result at project listing. Review cached data provenance. |
| 17 | file-access-to-http | e2e/helpers/releaseAdmin.ts:145 | Test project creation, verify fixture origin. |
| 18 | file-access-to-http | e2e/realtime-scope-e2e.spec.ts:68 | Test scoped requests; verify no credential outside configured fixture. |
| 19 | file-access-to-http | e2e/realtime-scope-e2e.spec.ts:69 | Separate scoped test request; same verification. |
| 20 | file-access-to-http | scripts/cloud-mtls-health-probe.mjs:14 | Operator-owned read-only destination/trust map and client cert; verify pinned peer and private mount. |
| 21 | http-to-file-access | e2e/helpers/releaseAdmin.ts:60 | Fixture cache writes response token/scope; verify strict schema, exclusive atomic storage, private ownership. |
| 22 | http-to-file-access | scripts/cloud-worker.mjs:112 | Enrollment response written to reserved private descriptor; check response ID/token grammar and size. |
| 23 | http-to-file-access | server/tests/docker.integration.test.ts:290 | Fixture enrollment response to exclusive private file; verify validated shape/permissions. |
| 24 | user-controlled-bypass | server/apiEngine/apiGateway.ts:183 | JWT vs API key branch; verify absence/malformed credential handling and scoped session. |
| 25 | user-controlled-bypass | server/apiEngine/apiGateway.ts:183 | Separate result: raw header and key selection. Candidate real live role and organization check. |
| 26 | user-controlled-bypass | server/middleware/auth.ts:89 | API key vs JWT path; real live role and active status enforced. |
| 27 | user-controlled-bypass | server/routes/adminAuth.ts:138 | Optional MFA code presence; no session before verified factor/recovery code. Negative and replay tests needed. |
| 28 | user-controlled-bypass | server/routes/adminAuth.ts:225 | Logout: candidate resolves live session and verifies owner before revoke. |
| 29 | user-controlled-bypass | server/routes/authEngine.ts:395 | Fixture logout: candidate asserts access token, matching session/user/scope. |
| 30 | user-controlled-bypass | server/routes/functions.ts:77 | API key vs JWT branch; candidate uses live role in real mode. |
| 31 | user-controlled-bypass | server/routes/storage.ts:87 | Fixture-only key/JWT/fallback path; ensure no production exposure. |
| 32 | user-controlled-bypass | server/routes/realAuth.ts:65 | Login MFA branch; verify factor/recovery proof before issuing session. |
| 33 | user-controlled-bypass | server/routes/realAuth.ts:68 | Logout: require access token type and matching session scope. |
| 34 | user-controlled-bypass | server/routes/realAuth.ts:94 | MFA challenge; successful TOTP/recovery proof required. Ticket replay still open. |
| 35 | user-controlled-bypass | server/routes/realAuth.ts:98 | MFA disable; authenticated live session plus current TOTP/recovery required. Verify negative proof. |
| 36 | remote-property-injection | server/realtime/authorization.ts:270 | Dynamic row keys are functional requirement; own null-prototype record, protected-key denylist. Test nested keys and downstream serialization; do not suppress. |

Additional candidate: atomic Redis consume for passkey registration/authentication challenge, active user and tenant scope checks, no credential response issued on invalid flow. Re-run all gates and compare complete SARIF identities; alerts associated with intentionally supported dynamic SQL or transfers cannot be called false positives without individual evidence and review. Full closure still blocked by remaining findings and user requirement of zero alerts.
