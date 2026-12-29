-- Persist only public certificate fingerprints, not private keys.
ALTER TABLE cloud_release_sessions ADD COLUMN IF NOT EXISTS service_fingerprint VARCHAR(64) CHECK(service_fingerprint ~ '^[a-f0-9]{64}$');
ALTER TABLE cloud_release_sessions ADD COLUMN IF NOT EXISTS gateway_fingerprint VARCHAR(64) CHECK(gateway_fingerprint ~ '^[a-f0-9]{64}$');
ALTER TABLE cloud_release_sessions ADD COLUMN IF NOT EXISTS recovery_requested_at TIMESTAMPTZ;
ALTER TABLE cloud_release_sessions ADD COLUMN IF NOT EXISTS recovered_at TIMESTAMPTZ;
-- Keep the reservation charged until actual cleanup has been attested.
CREATE INDEX IF NOT EXISTS cloud_release_sessions_unfinished_idx ON cloud_release_sessions(workload_id) WHERE state IN ('starting','running','stopping');
