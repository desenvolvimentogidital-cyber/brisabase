# Phase 07 — remaining CodeQL register
Baseline e7463e45, SARIF 18296393451, 29 results, 23 high / 6 medium, 0 critical. All six workflows passed. This register records each result and the consolidated candidate's relevant controls; no result is dismissed or asserted fixed before a fresh scan. Intentional dataflows are not automatically false positives.

| # | Rule and baseline sink | Review and candidate evidence |
|---|---|---|
| 1 | insufficient-password-hash cryptoUtils.ts:85 | Actor identity flows to a rate-limit key digest, not password verification. Check context; actual login now atomically reserves verified TOTP step. |
| 2 | insufficient-password-hash jwt.ts:68 | Actor identity flows to signed JWT payload, HMAC signature is not password storage. Keep signature; review provenance. |
| 3 | sql-injection postgres.ts:62 | Visual column defaults, scoped function/trigger construction. Identifier/type/default validation; block DDL and session maintenance in functions. Raw DDL remains intentional; stronger tenant privilege proof required. |
| 4 | sql-injection databasePhase2.ts:164 | Visual ALTER DEFAULT uses reconstructed literal/allowlisted expression. Verify hostile literal regression. |
| 5 | sql-injection databasePhase2.ts:248 | Authorized view SQL; scoped parser and native RLS binding, candidate blocks registry casts and cross-scope destructive operations. |
| 6 | sql-injection databasePhase2.ts:277 | Authorized materialized view definition; same controls. |
| 7 | sql-injection realProjectDatabase.ts:237 | Typed CREATE TABLE, identifiers and reconstructed defaults; candidate verifies registry identity. |
| 8 | sql-injection realProjectDatabase.ts:417 | Raw SQL editor intentionally accepts SQL; scoped parser, bounded execution, tenant registry, scoped active query IDs. |
| 9 | sql-injection realProjectDatabase.ts:460 | Authorized EXPLAIN, read-only transaction, scoped parser/registry and query ID. |
| 10 | sql-injection realProjectDatabase.ts:487 | Authorized migration SQL; guarded schema and transaction. No claim of full SQL isolation without separate role/grammar architecture. |
| 11 | file-access-to-http developer/cli/brisabase.mjs:94 | Explicit local config to API. Bounded descriptor, regular file, validated scope fields, origin and path. |
| 12 | file-access-to-http developer/cli/brisabase.mjs:247 | Explicit storage download uses validated config headers; intentional network request. |
| 13 | file-access-to-http scripts/cloud-mtls-health-probe.mjs:14 | Read-only operator map to private mTLS target. Candidate bounded no-follow map, private IP, port, certificate validation and pinned peer. |
| 14 | http-to-file-access e2e/helpers/releaseAdmin.ts:100 | Intentional disposable test session cache; origin-bound validated fields, private directory, exclusive atomic write, teardown. Keep private storage rather than move bearer into process environment. |
| 15 | http-to-file-access scripts/cloud-worker.mjs:112 | Intentional credential enrollment response. Exclusive reserved descriptor, response type/secret validation, trusted input ID. |
| 16 | http-to-file-access server/tests/docker.integration.test.ts:290 | Disposable fixture writes enrollment response to exclusive private file. Test-only, validate identifier and token before write. |
| 17 | user-controlled-bypass apiGateway.ts:185 (authorization) | Gateway validates presented credentials; candidate rejects distinct simultaneous API key and bearer. |
| 18 | user-controlled-bypass apiGateway.ts:185 (API key) | Same condition, separate result. Scope checks and one-principal header rule. |
| 19 | user-controlled-bypass middleware/auth.ts:91 | Authentication selection; malformed/mixed credentials rejected, control-plane authorization separate. |
| 20 | user-controlled-bypass adminAuth.ts:147 | Missing second factor cannot issue session; verified TOTP step single-use for login; bounded recovery grammar. |
| 21 | user-controlled-bypass adminAuth.ts:234 | Idempotent logout only revokes validated matching session; no privilege granted if missing token. |
| 22 | user-controlled-bypass authEngine.ts:395 | Fixture logout validates access JWT/session ownership/scope, no privilege granted. |
| 23 | user-controlled-bypass functions.ts:79 | API key vs JWT vs public invocation selection. Reject conflicting credentials before branch; project scope validated. |
| 24 | user-controlled-bypass realAuth.ts:87 | MFA login proof, verified TOTP step atomic consumption; recovery code atomic database consumption. |
| 25 | user-controlled-bypass realAuth.ts:90 | Logout validates token and live session, idempotent no-auth result does not authenticate. |
| 26 | user-controlled-bypass storage.ts:89 | Mock-only gateway; reject conflicting credential headers, production uses realStorage. |
| 27 | user-controlled-bypass realAuth.ts:116 | MFA challenge validates scoped one-use ticket plus proof; atomic TOTP step reservation. |
| 28 | user-controlled-bypass realAuth.ts:117 | Enrollment accepts a verified active access session or scoped one-use enrollment ticket, not arbitrary bearer. |
| 29 | user-controlled-bypass realAuth.ts:120 | Disabling MFA requires active scoped session and valid current factor or recovery proof; no missing-proof bypass. |

Release criteria: all six gates on the same candidate SHA, compare raw SARIF multiset with this baseline, no new findings, investigate each surviving finding with evidence. Zero raw findings cannot be guaranteed while intended SQL and file/network features remain; confirmed non-vulnerable flows require explicit review, not blanket suppression. No dismissals, no merge, no deploy. Candidate changes reject distinct mixed credentials (SDK sends one), block some raw SQL/PLpgSQL constructs, reject noncanonical tenant registry records and symlinked CLI config on supported systems. TOTP replay protection covers login, not every separate administrative operation. No claim of production failover.
