-- Cloud phase 07: durable mutual exclusion across API replicas.
-- No automatic expiry: after a crash, an operator must prove the prior worker is stopped before clearing its claim.
CREATE TABLE IF NOT EXISTS public.backup_operation_locks (
  organization_id TEXT NOT NULL,
  project_id TEXT NOT NULL,
  environment_id TEXT NOT NULL,
  token UUID NOT NULL,
  operation TEXT NOT NULL CHECK (operation IN ('create','restore','delete','verify','retention')),
  started_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (organization_id, project_id, environment_id)
);
