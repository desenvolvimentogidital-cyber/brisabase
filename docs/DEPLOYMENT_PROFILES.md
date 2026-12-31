# BrisaBase Deployment Profiles

> **Atualização de continuidade — 31/12/2026.** Fase 09 homologada tecnicamente em ambiente descartável (31/12/2026), candidato `1.0.1-beta.1`, SHA `c36ca0c24c79d420c6beb09d5e3266fa366a662a`, [PR #68 aberta e sem merge](https://github.com/desenvolvimentogidital-cyber/brisabase/pull/68), [aceite registrado](https://github.com/desenvolvimentogidital-cyber/brisabase/pull/68#issuecomment-8260844200). Main não promovida. Fases operacionais 10/11 adiadas; E01–E11 são o ciclo de evolução, não certificação de produção. Sem contratação, deploy, migração, tag, publicação ou merge sem autorização. Android primeiro.

Self-hosted próprio é a prioridade; perfil managed/enterprise permanece opcional e desativado para este ciclo. Linux, Docker, Caddy, PostgreSQL, Redis compatível e RustFS já qualificado; Valkey/pgvector somente após qualificação. Não executar comandos de implantação agora.

[Roadmap](EVOLUTION_ROADMAP.md) · [Matriz](FEATURE_MATRIX.md) · [Independência](SELF_HOSTED_INDEPENDENCE.md) · [Auditoria E01](E01_AUDIT.md)

---

BrisaBase uses one application codebase and one public API surface across deployment sizes. Profiles change topology and operational guarantees; they do not change project schemas or SDK contracts.

## CLI-first onboarding

The official `brisabase` command is the recommended entrypoint for deployment profiles and named targets. Repository-maintainer scripts such as `npm run deployment -- ...` and `npm run target -- ...` remain available for compatibility, but user-facing examples use the CLI directly.

For the simplest local path:

```bash
brisabase deployment init hobby
brisabase up
```

`brisabase up` is intentionally a Hobby-only shortcut. Use `brisabase deployment up <profile>` for Self-Hosted or Enterprise so a production topology is always explicit.

## 1. Hobby / Local

Audience: beginners, students, prototypes and personal projects.

Topology:
- BrisaBase API/console in Docker;
- PostgreSQL, Redis, MinIO and Mailpit bundled locally;
- Functions Executor isolated in its own container;
- all host ports bound to `127.0.0.1` by the base local Compose;
- development-only local credentials are never accepted by the production validator.

Start:

```bash
brisabase deployment init hobby
brisabase up
# Equivalent explicit form:
brisabase deployment up hobby
```

The generated `.env.hobby` is intentionally local-only. Do not expose the Hobby stack directly to the internet.

## 2. Self-Hosted

Audience: professional developers, startups and teams running BrisaBase on one VPS or dedicated server.

Topology:
- bundled PostgreSQL, Redis and MinIO;
- Caddy TLS edge;
- isolated Functions execution plane;
- persistent Docker volumes;
- production secrets and immutable dependency images;
- production contract explicitly limited to `single-host`.

Start:

```bash
brisabase deployment init self-hosted
# BrisaBase secrets are generated automatically with independent random values.
# Configure domains and immutable image digests in .env.production.
brisabase deployment doctor self-hosted
brisabase deployment up self-hosted
```

`deployment init` writes the generated production environment with restrictive file permissions where the operating system supports them. It does not print generated secret values to the console.

`BRISABASE_PRODUCTION_TIER=ha` is deliberately rejected for this profile. High availability requires external infrastructure and the Enterprise profile.

## 3. Enterprise / External Infrastructure

Audience: large companies and regulated environments that already operate managed databases, caches, object storage, ingress/WAF and centralized observability.

Topology:
- BrisaBase application container, suitable for replication by the customer's orchestrator;
- a short-lived hardened migration container that receives `DATABASE_MIGRATION_URL`;
- the long-running BrisaBase runtime receives only the lower-privilege `DATABASE_URL`;
- external PostgreSQL over TLS;
- external authenticated Redis over TLS;
- external S3-compatible storage over HTTPS;
- optional external Functions execution service over HTTPS;
- optional bundled Caddy edge (`--profile edge`) or an existing corporate load balancer/WAF;
- `managed` deployment mode and `ha` production tier;
- no bundled PostgreSQL, Redis, MinIO or single-node Functions Executor in `docker-compose.enterprise.yml`.

The Enterprise profile deliberately does not label the single Functions container used by Hobby/Self-Hosted as HA. `FUNCTIONS_ENABLED=false` is the safe default. When a company deploys a replicated Functions plane behind its own internal/public HTTPS service, set:

```bash
FUNCTIONS_ENABLED=true
FUNCTIONS_EXECUTOR_URL=https://functions.example.com
FUNCTIONS_EXECUTOR_TOKEN=<unique-random-secret>
FUNCTIONS_RPC_CALLBACK_ORIGIN=https://brisabase.example.com
```

Start:

```bash
brisabase deployment init enterprise
# BrisaBase-owned secrets are generated automatically.
# Configure PostgreSQL/Redis/S3 credentials, domains and immutable images.
brisabase deployment doctor enterprise
brisabase deployment up enterprise
```

The application credential and migration credential must be different accounts in real enterprise infrastructure. `DATABASE_MIGRATION_URL` is consumed only by the migration service; it is intentionally absent from the application container.

Optional bundled edge:

```bash
docker compose --env-file .env.enterprise -f docker-compose.enterprise.yml --profile edge up -d
```

## Switching a project between local and remote instances

`brisabase.json` contains the API URL used by the CLI. Named targets preserve several safe origins and switch that URL without moving credentials into the target file.

```bash
brisabase target add local http://localhost:3000
brisabase target add empresa https://baas.empresa.com
brisabase target list
brisabase target use empresa
brisabase target doctor empresa
```

Remote targets must use HTTPS. URLs containing usernames, passwords, query strings or fragments are rejected. `brisabase.targets.json` contains only target names and URLs and is ignored by Git so workstation-specific target state is not committed accidentally. The stored admin session remains in the CLI session store.

This supports the intended workflow:

```text
same application + same migrations + same SDK
              │
       ┌──────┴──────┐
       │             │
 localhost       own server
       │             │
       └──── target switch ────┘
```

## Migration path

A team can grow without changing application code:

```text
Hobby / localhost
      ↓
Self-Hosted / one VPS
      ↓
Enterprise / external PostgreSQL + Redis + S3 + ingress
```

Keep the same project IDs, migrations, REST/GraphQL contracts and SDK. Move infrastructure components through supported configuration and controlled backup/restore procedures rather than copying live database files.

## Profile rules

| Control | Hobby | Self-Hosted | Enterprise |
| --- | --- | --- | --- |
| Internet-facing production | No | Yes | Yes |
| Bundled PostgreSQL | Yes | Yes | No |
| Bundled Redis | Yes | Yes | No |
| Bundled MinIO | Yes | Yes | No |
| Bundled Functions executor | Yes | Yes | No; external HTTPS when enabled |
| TLS required | No (loopback) | Yes | Yes |
| Distributed Redis coordination | Local Redis | Bundled Redis | External Redis |
| Migration credential in app runtime | N/A/local | Bundled topology | No; migration service only |
| HA claim | No | No | Yes, infrastructure-dependent |
| Corporate WAF/LB | Optional/not needed | Optional | Recommended |
| External observability | Optional | Optional | Recommended |

## Important distinction: plan vs deployment profile

Commercial tiers (Free/Pro/Team/Enterprise) are billing/entitlement concepts. Deployment profiles (Hobby/Self-Hosted/Enterprise) describe infrastructure topology. Do not infer a commercial entitlement only from the Compose file a customer runs.

## Independent encrypted backup replica (Cloud phase 07)

The optional `BACKUP_REPLICA_ENABLED=true` mode writes a second encrypted artifact to a separate S3-compatible endpoint, using `BACKUP_REPLICA_ENDPOINT`, `BACKUP_REPLICA_BUCKET`, `BACKUP_REPLICA_ACCESS_KEY`, `BACKUP_REPLICA_SECRET_KEY` and optional `BACKUP_REPLICA_REGION`. Provision the bucket and a narrowly scoped read/write identity in advance. Use HTTPS; only isolated integration fixtures may use HTTP. Do not reuse the primary endpoint, bucket or credentials. Configure on the application service, not the function executor. Do not commit secrets.

A new backup is not recorded as completed until the replica write and byte-for-byte read-back succeed. The original backup remains compatible. Reads fall back to the replica if the primary artifact is missing or unavailable; existing artifacts must be separately copied and verified before claiming coverage. The fallback still requires the control database catalog and the original encryption key; it is not a complete disaster-recovery solution. Primary retention/deletion never deletes the replica. The operator must manage replica retention and preserve all referenced incremental bases. A failed write or catalog transaction can leave an orphan artifact; inventory and reconcile it before disposal.

Different hostnames and credentials do not prove separate physical media. An independent host/media, offline key escrow, catalog recovery, backup-size bounds, a real loss-and-restore drill and measured RPO/RTO are still required for certification. No external provider or purchase is assumed. Disabling the option preserves legacy operation but does not qualify as independent backup.

### Disposable independent-recovery gate

The phase 07 S3 qualification additionally runs `scripts/qualify-backup-replica.sh` with explicit disposable opt-in. Three fresh RustFS containers and two fresh PostgreSQL instances use unique volumes and generated fixture credentials; source containers are stopped before recovery. The test recovers an authenticated encrypted component artifact from the replica, checks corruption/wrong key/scope mismatch, restores an actual PostgreSQL dump and verifies an object in an empty target bucket. RPO/RTO are fixture measurements only. The catalog metadata and encryption key remain available on the runner. This is a component drill, not yet the full BackupEngine API workflow or a different physical failure domain.

### Backup operation coordination

Cloud phase 07 adds a durable PostgreSQL claim per organization/project/environment for create, verify, restore, delete and retention. A conflicting operation fails closed; unrelated scopes can proceed. The claim is released only by its owner token, including on ordinary exceptions. A crash or uncertain database response may intentionally leave a claim; no TTL or automatic takeover is allowed because a prior worker might still be mutating data. An operator must stop/fence the prior worker, check active restore processes and PostgreSQL/Storage consistency, preserve audit evidence, then reconcile the specific claim in a controlled maintenance window. Do not delete all claims or clear an active claim. This coordinates backup operations, not normal application writes, nor external PITR operators. All API replicas must use the same migrated version before relying on the control.
