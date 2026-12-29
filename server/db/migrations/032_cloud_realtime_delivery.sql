-- Durable CDC journal, ordered and bounded per project/environment.
CREATE TABLE realtime_delivery_heads (
  project_id VARCHAR(64) NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  environment_id VARCHAR(64) NOT NULL REFERENCES project_environments(id) ON DELETE CASCADE,
  organization_id VARCHAR(64) NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  head BIGINT NOT NULL DEFAULT 0, floor BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY(project_id,environment_id)
);
CREATE TABLE realtime_delivery_events (
  project_id VARCHAR(64) NOT NULL, environment_id VARCHAR(64) NOT NULL,
  sequence BIGINT NOT NULL, event_id TEXT NOT NULL, event JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY(project_id,environment_id,sequence),
  UNIQUE(project_id,environment_id,event_id),
  FOREIGN KEY(project_id,environment_id) REFERENCES realtime_delivery_heads(project_id,environment_id) ON DELETE CASCADE
);
CREATE TABLE realtime_presence_leases (
  project_id VARCHAR(64) NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  environment_id VARCHAR(64) NOT NULL REFERENCES project_environments(id) ON DELETE CASCADE,
  channel TEXT NOT NULL, connection_id TEXT NOT NULL, state JSONB NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY(project_id,environment_id,channel,connection_id)
);
CREATE INDEX realtime_presence_expiry ON realtime_presence_leases(expires_at);
