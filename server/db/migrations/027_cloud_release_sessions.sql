-- Durable authorization for isolated lifecycle qualification only.
-- One session per reservation; no automatic restart or production enablement.
CREATE TABLE IF NOT EXISTS cloud_release_sessions (
 id UUID PRIMARY KEY,
 workload_id UUID NOT NULL UNIQUE REFERENCES cloud_workload_requests(id) ON DELETE CASCADE,
 worker_id UUID NOT NULL REFERENCES cloud_workers(id) ON DELETE CASCADE,
 authorized_by VARCHAR(64) NOT NULL,
 state VARCHAR(24) NOT NULL DEFAULT 'authorized' CHECK(state IN ('authorized','starting','running','stopping','stopped')),
 lease_id UUID UNIQUE,
 lease_until TIMESTAMPTZ,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 started_at TIMESTAMPTZ,
 last_renewed_at TIMESTAMPTZ,
 stopped_at TIMESTAMPTZ,
 CHECK ((state='authorized' AND lease_id IS NULL) OR state IN ('stopping','stopped') OR (lease_id IS NOT NULL AND lease_until IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS cloud_release_sessions_worker_idx ON cloud_release_sessions(worker_id,state);
