-- Persist terminal result and deferred cleanup without losing part reservations.
ALTER TABLE storage_multipart_uploads ADD COLUMN completed_object JSONB;
ALTER TABLE storage_multipart_uploads ADD COLUMN obsolete_parts JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE storage_multipart_uploads ADD COLUMN obsolete_bytes BIGINT NOT NULL DEFAULT 0 CHECK(obsolete_bytes>=0);
ALTER TABLE storage_multipart_uploads ADD COLUMN parts_cleaned_at TIMESTAMPTZ;
-- Previously terminal sessions had already deleted their recorded parts.
UPDATE storage_multipart_uploads SET parts_cleaned_at=updated_at WHERE status IN ('completed','aborted');
CREATE INDEX idx_cloud_multipart_cleanup ON storage_multipart_uploads(status,updated_at) WHERE parts_cleaned_at IS NULL;
