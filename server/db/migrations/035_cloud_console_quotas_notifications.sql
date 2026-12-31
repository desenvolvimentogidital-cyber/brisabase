-- Cloud 08: per-project limits and per-user acknowledgement of persisted alerts.
CREATE TABLE public.cloud_project_quotas (
 project_id VARCHAR(64) PRIMARY KEY,
 organization_id VARCHAR(64) NOT NULL,
 storage_bytes BIGINT CHECK(storage_bytes BETWEEN 0 AND 9007199254740991),
 api_requests BIGINT CHECK(api_requests BETWEEN 0 AND 9007199254740991),
 database_warning_bytes BIGINT CHECK(database_warning_bytes BETWEEN 0 AND 9007199254740991),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 FOREIGN KEY(project_id,organization_id) REFERENCES projects(id,organization_id) ON DELETE CASCADE
);
CREATE TABLE public.cloud_project_api_months (
 project_id VARCHAR(64) NOT NULL,
 organization_id VARCHAR(64) NOT NULL,
 month_utc DATE NOT NULL,
 requests BIGINT NOT NULL DEFAULT 0 CHECK(requests>=0),
 PRIMARY KEY(project_id,month_utc),
 FOREIGN KEY(project_id,organization_id) REFERENCES projects(id,organization_id) ON DELETE CASCADE
);
CREATE TABLE public.cloud_console_alert_reads (
 user_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 event_id VARCHAR(64) NOT NULL REFERENCES observability_alert_events(id) ON DELETE CASCADE,
 read_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 PRIMARY KEY(user_id,event_id)
);
CREATE INDEX cloud_console_alert_reads_event ON public.cloud_console_alert_reads(event_id);
