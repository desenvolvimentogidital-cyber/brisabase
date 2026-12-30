-- Retain a tombstone for pruned Hosting deployments so versions are never reused.
ALTER TABLE hosting_deployments DROP CONSTRAINT IF EXISTS hosting_deployments_status_check;
ALTER TABLE hosting_deployments ADD CONSTRAINT hosting_deployments_status_check CHECK (status IN ('uploading','ready','active','failed','superseded','pruned'));
