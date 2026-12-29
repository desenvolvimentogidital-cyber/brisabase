# Segurança do BrisaBase 1.0

## Controles técnicos
- isolamento por organização/projeto/ambiente e RLS;
- sessões administrativas, MFA/TOTP, passkeys e Enterprise SSO;
- RBAC, custom roles, IP allowlist e audit logs;
- secrets criptografados e rotação de chaves;
- proteção SSRF para integrações externas;
- rate limiting e limites de payload/query;
- backups criptografados, recovery drills e PITR condicionado à certificação;
- executor de Functions em plano de execução privado;
- imagens de produção imutáveis e validação de configuração.

## Relato de vulnerabilidade
Use o [Security Advisory privado](https://github.com/desenvolvimentogidital-cyber/brisabase/security/advisories/new). A política completa está em `SECURITY.md` e o build publica `public/.well-known/security.txt`. Não divulgue detalhes exploráveis publicamente antes de haver mitigação coordenada.

## Compliance
O Compliance Center produz evidências técnicas. Ele **não representa certificação jurídica ou auditoria SOC 2/GDPR** por si só.

### API key digests and rotation

New machine-generated API keys use a versioned HMAC-SHA-256 digest derived from the authentication encryption secret with purpose separation. The old SHA-256 digest is accepted only for migration of an active legacy record after successful lookup, then replaced atomically. Human passwords use the separate password KDF. The old `API_KEY_HASH_ALGORITHM=sha256` setting is a configuration compatibility alias, not a request to issue weakly protected keys. Retain the old authentication secret in `AUTH_ENCRYPTION_KEY_PREVIOUS` during key rotation until active keys have migrated or been reissued. Protect and back up this secret separately; an old release cannot verify new HMAC digests. Plan rollback and key rotation before production.

Local filesystem storage is test-only. The restart qualification fixture is a private temporary regular file with validated identifiers and a disposable credential; it is not a release artifact. No CodeQL rules are disabled by this change.

### Phase 05 — review of PR 64 CodeQL annotations

Reviewed SARIF analysis 2509308986 against commit 61ed117d3f5004ede89e517b1ee2e57a2bf4257b. Nine PR annotations were reviewed, distinct from the full branch inventory (155 results). No rule, query, severity threshold, alert state or gate is changed by this patch.

| Original location | Evidence and disposition |
| --- | --- |
| apiGateway.ts:36 | The traced inputs are resolved project/environment identifiers and principal IDs, not credential verifiers. Use an unambiguous scoped rate-limit tuple; hash only the client IP. |
| cryptoUtils.ts:78 | Four displayed flows are auth rate-limit identities. Separate operational counters from token hashing. The additional OAuth cookie source is a 32-byte random state; compare fixed-format states in constant time. Preserve random token lookup digests. |
| backup/encryption.ts:11 | SHA-256 checksums verify authenticated encrypted backups and the decrypted payload, including configuration backups. Not a password verifier. Changing the format would break old restores. Preserve; security review of exposure and backup access remains required. |
| realProjectDatabase.ts:25 | Input is the project/environment ID pair. Digest creates a stable schema identifier; changing it risks orphaning existing databases. Preserve. |
| routes/developer.ts:102 | Input is generated OpenAPI or TypeScript content, including project/environment identifiers. SHA-256 is an artifact checksum, not password storage. Preserve. |
| s3StorageAdapter.ts:59 | SHA-256 of the canonical request is mandated by S3 Signature V4. Preserve protocol compatibility. |
| storageEngine.ts:1046 | HMAC authenticates a signed access capability with a server key; it is not a password verifier. Preserve the existing token format. |
| localStorageAdapter.ts:48 | Harden private directory traversal, validate every ancestor, reject links, avoid recursive creation of untrusted paths, and apply checks to copy/move/read. |
| localStorageAdapter.ts:57 | Uploads intentionally persist opaque bytes in the test-only adapter. Keep real upload tests, restrict file operations to checked private directories, create exclusive server-named temporary files and atomically replace the target. Production uses the S3 adapter. |

The two operational rate-limit namespaces change to v2. Deploy only as a coordinated update; existing ephemeral rate counters are not migrated and restart at the new namespace. This is a pre-production branch, not a production rollout. No password hash, API-key digest, backup checksum, S3 signature or stored schema identifier format is changed.

A remaining static-analysis annotation requires explicit review against the new SARIF; this record is not an alert dismissal or a claim of a green security check. CodeQL analysis and all release gates must be rerun.
