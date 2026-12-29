-- Phase 02: durable qualification attempt history and receipt.
-- No new execution permission. Existing terminal attempts cannot be reconstructed.
CREATE TABLE IF NOT EXISTS cloud_qualification_attempts (
  lease_id UUID PRIMARY KEY,
  workload_id UUID NOT NULL REFERENCES cloud_workload_requests(id) ON DELETE CASCADE,
  worker_id UUID NOT NULL,
  attempt_no INTEGER NOT NULL CHECK (attempt_no BETWEEN 1 AND 3),
  state VARCHAR(24) NOT NULL CHECK (state IN ('leased','qualified','rejected','expired','invalidated','cancelled')),
  started_at TIMESTAMPTZ NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  finished_at TIMESTAMPTZ,
  UNIQUE(workload_id,attempt_no)
);
CREATE INDEX IF NOT EXISTS cloud_qualification_attempts_worker_idx ON cloud_qualification_attempts(worker_id,workload_id);
-- Backfill only a currently identifiable outstanding lease.
INSERT INTO cloud_qualification_attempts(lease_id,workload_id,worker_id,attempt_no,state,started_at,expires_at)
SELECT qualification_lease_id,id,qualification_worker_id,qualification_attempts,'leased',
  qualification_lease_until-interval '2 minutes',qualification_lease_until
FROM cloud_workload_requests
WHERE status='pending_worker' AND qualification_status='leased'
  AND qualification_lease_id IS NOT NULL AND qualification_worker_id IS NOT NULL
  AND qualification_lease_until IS NOT NULL
ON CONFLICT(lease_id) DO NOTHING;

CREATE OR REPLACE FUNCTION public.record_cloud_qualification_attempt()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE terminal_state text;
BEGIN
  IF OLD.qualification_status='leased' AND OLD.qualification_lease_id IS NOT NULL
     AND (NEW.qualification_lease_id IS DISTINCT FROM OLD.qualification_lease_id
       OR NEW.qualification_status IS DISTINCT FROM OLD.qualification_status
       OR NEW.status IS DISTINCT FROM OLD.status) THEN
    terminal_state := CASE
      WHEN NEW.status='cancelled' THEN 'cancelled'
      WHEN NEW.qualification_status IN ('qualified','rejected') THEN NEW.qualification_status
      WHEN OLD.qualification_lease_until<=clock_timestamp() THEN 'expired'
      ELSE 'invalidated'
    END;
    UPDATE public.cloud_qualification_attempts
      SET state=terminal_state,finished_at=clock_timestamp()
      WHERE lease_id=OLD.qualification_lease_id AND state='leased';
    IF NOT FOUND AND OLD.status='pending_worker' THEN
      RAISE EXCEPTION 'Missing cloud qualification attempt';
    END IF;
  END IF;
  IF NEW.status='pending_worker' AND NEW.qualification_status='leased'
     AND NEW.qualification_lease_id IS NOT NULL
     AND NEW.qualification_lease_id IS DISTINCT FROM OLD.qualification_lease_id THEN
    INSERT INTO public.cloud_qualification_attempts
      (lease_id,workload_id,worker_id,attempt_no,state,started_at,expires_at)
    VALUES (NEW.qualification_lease_id,NEW.id,NEW.qualification_worker_id,
      NEW.qualification_attempts,'leased',clock_timestamp(),NEW.qualification_lease_until);
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER cloud_qualification_attempt_history
AFTER UPDATE OF qualification_status,qualification_lease_id,status
ON public.cloud_workload_requests
FOR EACH ROW EXECUTE FUNCTION public.record_cloud_qualification_attempt();
