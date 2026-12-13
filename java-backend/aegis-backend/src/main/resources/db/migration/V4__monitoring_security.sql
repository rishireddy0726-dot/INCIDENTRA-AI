BEGIN;

ALTER TABLE website_monitors
ADD COLUMN IF NOT EXISTS last_verification_attempt_at TIMESTAMP;

ALTER TABLE website_monitors
ADD COLUMN IF NOT EXISTS next_verification_at TIMESTAMP;

ALTER TABLE incidents
ADD COLUMN IF NOT EXISTS incident_source VARCHAR(40)
NOT NULL DEFAULT 'LEGACY';

CREATE TABLE IF NOT EXISTS incidentra_request_quotas (
    quota_scope VARCHAR(40) NOT NULL,
    subject_key VARCHAR(100) NOT NULL,
    window_start TIMESTAMP NOT NULL,
    request_count INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (quota_scope, subject_key, window_start),
    CHECK (request_count >= 0)
);

CREATE INDEX IF NOT EXISTS idx_request_quota_cleanup
ON incidentra_request_quotas(window_start);

CREATE INDEX IF NOT EXISTS idx_monitor_reverification
ON website_monitors(next_verification_at)
WHERE verification_status = 'VERIFIED';

CREATE INDEX IF NOT EXISTS idx_monitor_check_retention
ON website_monitor_checks(checked_at);

CREATE INDEX IF NOT EXISTS idx_incident_source
ON incidents(application_id, incident_source, status);

COMMIT;