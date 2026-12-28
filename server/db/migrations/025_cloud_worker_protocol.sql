-- Phase 02: scoped worker enrollment and non-executing specification qualification.
CREATE TABLE IF NOT EXISTS cloud_workers (
  id UUID PRIMARY KEY,
  organization_id VARCHAR(64) NOT NULL,
  project_id VARCHAR(64) NOT NULL,
  environment_id VARCHAR(64) NOT NULL,
  name VARCHAR(63) NOT NULL,
  enrollment_hash CHAR(64) UNIQUE,
  enrollment_expires_at TIMESTAMPTZ,
  token_hash CHAR(64) UNIQUE,
  enrolled_at TIMESTAMPTZ,
  last_seen_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY(project_id, organization_id) REFERENCES projects(id, organization_id) ON DELETE CASCADE,
  FOREIGN KEY(environment_id, project_id) REFERENCES project_environments(id, project_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS cloud_workers_scope_idx ON cloud_workers(organization_id, project_id, environment_id);
ALTER TABLE cloud_workload_requests ADD COLUMN IF NOT EXISTS qualification_status VARCHAR(24) NOT NULL DEFAULT 'pending' CHECK(qualification_status IN ('pending','leased','qualified','rejected','exhausted'));
ALTER TABLE cloud_workload_requests ADD COLUMN IF NOT EXISTS qualification_attempts INTEGER NOT NULL DEFAULT 0 CHECK(qualification_attempts BETWEEN 0 AND 3);
ALTER TABLE cloud_workload_requests ADD COLUMN IF NOT EXISTS qualification_worker_id UUID REFERENCES cloud_workers(id) ON DELETE SET NULL;
ALTER TABLE cloud_workload_requests ADD COLUMN IF NOT EXISTS qualification_lease_id UUID;
ALTER TABLE cloud_workload_requests ADD COLUMN IF NOT EXISTS qualification_lease_until TIMESTAMPTZ;
ALTER TABLE cloud_workload_requests ADD COLUMN IF NOT EXISTS qualified_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS cloud_qualification_queue_idx ON cloud_workload_requests(organization_id,project_id,environment_id,created_at) WHERE status='pending_worker';
