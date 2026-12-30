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

### Phase 05 — CodeQL review evidence

The reviewed SARIF analysis 2509308986 (commit 61ed117d3f5004ede89e517b1ee2e57a2bf4257b) and the subsequent PR annotations distinguish human password verification from other cryptographic purposes. At commit 86cc88b1facccb0be45db977fb7b9ed6674cb73e the five functional qualification gates passed; the CodeQL PR result still reported seven high and one medium alert. This is an investigation record, not a dismissal or an approval of those alerts.

| Location | Cryptographic purpose to verify |
| --- | --- |
| API gateway | Stable rate-limit identity, not a stored human password |
| Auth crypto utilities | Random-token lookup and operational identifiers; browser-bound OAuth state comparison now validates the exact token format and uses constant-time equality |
| Backup encryption | Integrity of an authenticated encrypted backup; preserve the restore format |
| Project database | Stable physical schema identifier; preserve access to existing data |
| Developer API | Artifact checksum |
| S3 adapter | Canonical request hashing required by Signature V4 |
| Storage engine | HMAC authentication of a scoped signed-access token |
| Local storage adapter | Intentional test-only upload persistence; verify containment and private file permissions |

The remaining alert paths must be checked against the fresh analysis of the current commit. Do not change cryptographic formats solely to affect static-analysis output. No rule or alert is suppressed. The added regression checks enforce OAuth state format and the separation of authorization metadata from credential verifiers. Existing Redis rate-limit key formats are unchanged.

The local filesystem fixture stores only AES-256-GCM authenticated envelopes, bound to the normalized object path, with private owner-only directories and atomic replacement. The fixture key is generated locally and excluded from the object API and listings. A default fixture directory is isolated per adapter; explicit private fixture directories can be reopened using their local key. Old plaintext fixture objects must be regenerated; this format is test-only and does not affect S3/RustFS or production backups. Authenticated range reads verify the whole fixture object before returning bytes. This is not protection against an attacker already controlling the test process or its OS account.
