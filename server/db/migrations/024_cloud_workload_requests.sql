-- Cloud phase 02: desired workload requests, not running containers.
-- Separate from legacy PR 43. No provider provisioning or Docker access.
CREATE UNIQUE INDEX IF NOT EXISTS cloud_projects_scope_uq ON projects(id, organization_id);
CREATE UNIQUE INDEX IF NOT EXISTS cloud_environments_scope_uq ON project_environments(id, project_id);
CREATE TABLE IF NOT EXISTS cloud_workload_requests (
  id UUID PRIMARY KEY,
  organization_id VARCHAR(64) NOT NULL,
  project_id VARCHAR(64) NOT NULL,
  environment_id VARCHAR(64) NOT NULL,
  request_key VARCHAR(80) NOT NULL,
  name VARCHAR(63) NOT NULL,
  image VARCHAR(512) NOT NULL,
  cpu_millis INTEGER NOT NULL CHECK(cpu_millis BETWEEN 100 AND 1000),
  memory_mib INTEGER NOT NULL CHECK(memory_mib BETWEEN 128 AND 1024),
  port INTEGER NOT NULL CHECK(port BETWEEN 1024 AND 65535),
  status VARCHAR(24) NOT NULL DEFAULT 'pending_worker' CHECK(status IN ('pending_worker','cancelled')),
  created_by VARCHAR(64) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  cancelled_at TIMESTAMPTZ,
  FOREIGN KEY(project_id, organization_id) REFERENCES projects(id, organization_id) ON DELETE CASCADE,
  FOREIGN KEY(environment_id, project_id) REFERENCES project_environments(id, project_id) ON DELETE CASCADE,
  UNIQUE(organization_id, project_id, environment_id, request_key)
);
CREATE INDEX IF NOT EXISTS cloud_workloads_scope_idx ON cloud_workload_requests(organization_id, project_id, environment_id, created_at DESC);
CREATE INDEX IF NOT EXISTS cloud_workloads_reserved_idx ON cloud_workload_requests(project_id) WHERE status='pending_worker';
