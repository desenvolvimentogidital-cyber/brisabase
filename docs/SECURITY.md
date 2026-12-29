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
