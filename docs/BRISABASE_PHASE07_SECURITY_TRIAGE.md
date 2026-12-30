# Phase 07 — SARIF inventory and triage
Immutable baseline 06: 27ddb8b67654a5a5e1daa1cc6fd5436e644fd3b2; baseline SARIF ZIP SHA-256 1022ec66dcf4c23d86dc7fbe636a51ed2ccf0cf37672315128e195354886acf1.
Reviewed source of inventory: da079816e5b6646776f15bfd5741f97fc2d81ec9, CodeQL run 52835010819 artifact 18275961509, ZIP SHA-256 5010e8c1e34d2fbb2586cfd4427704558f5a6fe6f911c58c01f1a2cbb0e49120. Multiset comparison by rule, URI and complete message: 134 → 132, two critical removed, no new matching identities. Counts alone are not a safety certificate. No suppression or severity downgrade.

| Rule | Count | Severity | Triage and remaining action |
|---|---:|---|---|
| polynomial-redos | 8 | High | Slug normalization in Functions/Hosting/preview/validators; admin and shared email validation; Storage prefix normalization. Linear alternatives and negative tests in candidate; rerun SARIF. |
| insufficient-password-hash | 1 | High | JWT HMAC path identified by MFA ticket taint; distinguish signed token from password verifier; inspect ticket creation, entropy, expiry and replay before disposition. |
| insecure-randomness | 4 | High | E2E fixture, client apiService, mockApi and ApisPage. Determine real vs mock/identifier usage; secure keys must be server-generated. |
| path-injection | 3 | High | BackupEngine local fixture file paths; identifier grammar already enforced by package 7 complement. Verify all accesses and real-runtime isolation; not dismissed. |
| missing-rate-limiting | 59 | High | Executor, adminAuth, advancedPlatform, billing, backup, authEngine, functionExecutorRpc, enterprise, graphql, functions, messaging, platformPitr, hosting, productionInfrastructure, REST, Storage, realAuth and server.ts. Distributed authentication throttling and perimeter exist but coverage must be verified route-by-route, particularly internal and public routes. |
| resource-exhaustion | 1 | High | Executor timeout input clamped to 1000–60000 ms; numeric NaN/default handling and child lifetime still require negative tests. |
| incomplete-sanitization | 2 | High | Prometheus label escaping corrected in candidate; SecurityPage wildcard filter requires review. |
| useless-regexp-character-escape | 1 | High | docker-db-tools-packaging test expression; test quality review. |
| clear-text-storage-of-sensitive-data | 1 | High | mockApi initial keys; verify mock isolation from real mode and localStorage. |
| clear-text-logging | 2 | High | Production env validator output: fixed failure messages and deployment mode; inspect all dataflows and logs; do not log real config. |
| sql-injection | 8 | High | postgres.ts generic query, databasePhase2 (3), realProjectDatabase (4). Priority manual sink/source review, identifier grammar and role/RLS negative tests; existing tenant tests do not prove every SQL flow safe. |
| user-controlled-bypass | 12 | High | API gateway, middleware auth, adminAuth, authEngine, functions, realAuth, storage. Prioritize tenant boundaries, server-derived privileges and malformed headers/body; current negative tests not blanket clearance. |
| remote-property-injection | 2 | High | realtime authorization and Storage headers; validate own keys/prototype exclusion. |
| file-system-race | 4 | High | cloud-release-recovery (3), disposable Docker test (1); custody/TOCTOU review. |
| regex/missing-regexp-anchor | 1 | High | admin UI API-mode contract test; test boundary review. |
| bad-code-sanitization | 2 | Medium | CLI and function templates; generated source trust boundaries review. |
| client-exposed-cookie | 2 | Medium | realAuth cookies; distinguish intentional browser-readable marker vs session secret; production flags review. |
| clear-text-cookie | 2 | Medium | realAuth cookies; inspect production HTTPS configuration and local-only HTTP fixture. |
| file-access-to-http | 13 | Medium | CLI (5), E2E helpers (5), realtime E2E (2), mTLS probe (1); distinguish explicit operator configuration from unintended exfiltration, restrict credential destination. |
| http-to-file-access | 4 | Medium | CLI, E2E helper, cloud worker and Docker integration test; inspect path validation, ownership, symlinks and write limits. |

Total: 109 high, 23 medium, zero critical. This is a grouped triage, not individual adjudication. Existing findings remain open until corrected or individually justified and approved. Candidate fixes must be confirmed by the next complete SARIF and regression gates. Do not describe the product as free of vulnerabilities. Prior npm audit found zero published dependency advisories and SBOM had 315 components; repeat for current SHA.

## Follow-up candidate

Integrated SHA fcf40b72: 123 results (100 high, 23 medium, zero critical), nine removed. Actual Compose perimeter passed; catalog drill failed while copying objects. This candidate adds explicit rate limits to 43 flagged API routes, a separate executor limiter, finite resource limits, prototype-key protection, and a dedicated least-privilege target S3 identity with empty-inventory verification, readback and sanitized stage-specific diagnostics. The previous log did not identify the exact cause of the copy failure. No finding is suppressed or declared eliminated until rerun. Other rate-limit, SQL, authorization, cookie and file-flow findings remain open.

## Second follow-up — rate limits and streaming recovery

Verified SARIF for 5e07218a (run 52844956080, artifact 18278274195): 78 results (55 high, 23 medium, zero critical), down from 123. Production Gate 52844956094 approved 600 load requests (p95 593.8 ms), 88 browser tests and real Compose network isolation, then failed at source-stream-0 due to the 64 MiB budget. The release fixture includes an actual 112 MiB resumed multipart object. Candidate stages one object at a time into a private temporary file, hashes and bounds its stream, uses signed streaming S3 upload and streaming readback before and after source loss. Per-object fixture cap 128 MiB, aggregate 256 MiB, encrypted backup artifacts retain 64 MiB cap. Source size/checksum verification and all existing assertions remain. Adds explicit rate limits at the remaining 15 reported HTTP entry points. No SARIF suppression, no lowering gates. Further SQL, authorization, file-flow and other findings require review; actual result subject to next SARIF and release gate.

## Third follow-up — compilation repair and input hardening

SHA b784936b: CodeQL artifact 18281121769 (run 52848129618) contains 63 results (40 high, 23 medium, 0 critical). Multiset comparison with 5e07218a by rule, file and message: exactly 15 removed, zero new; missing-rate-limiting category now zero. CI and Production Gate both failed at TypeScript checking due to collision between the new imported rateLimit and existing Functions rateLimit function. Candidate aliases the import and retains both layers. Catalog streaming test did not run in the failed gate. Also replaces insecure fixture/mock random IDs and secrets, removes persisted mock full-key values (mock key list is volatile on reload), makes templates literal, replaces all wildcard placeholders, restricts multipart fields and defines sanitized realtime own properties. The CLI default generated function no longer echoes its name; explicit supplied function files remain supported. No alert suppression. All results require a fresh SARIF and full release gate; remaining SQL/authorization/file-flow findings still require review.

## Fourth follow-up — cumulative authorization contract and credential boundaries

SHA e1b67a60: full SARIF artifact 18282340031, 54 results (33 high, 21 medium, zero critical). Comparison by rule, file and message with b784936b: nine removed, zero new. CI and Production Gate reached unit tests and failed on the old textual middleware assertion; the current candidate asserts the rate-limit/authentication/authorization order, not just the two old middleware calls. Catalog streaming did not execute. Candidate explicitly rejects MFA, preauthentication, refresh and control-plane JWTs at the five access gateways; legacy access JWTs without token_use remain subject to session verification in real mode. Adds own-property checks for SQL type maps and control-plane role maps, explicit production-secure OAuth state cookies, and exact Docker packaging line comparison. These hardening changes do not prove all SQL/authorization findings eliminated. No suppressions. A new full gate and SARIF are required.
