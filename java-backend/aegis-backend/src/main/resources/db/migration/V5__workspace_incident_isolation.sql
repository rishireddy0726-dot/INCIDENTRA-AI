BEGIN;

SET LOCAL lock_timeout = '10s';

LOCK TABLE incidents IN SHARE ROW EXCLUSIVE MODE;

DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM incidents
        WHERE application_id IS NOT NULL
          AND status IN ('OPEN', 'INVESTIGATING')
        GROUP BY application_id, incident_source, lower(description)
        HAVING COUNT(*) > 1
    ) THEN
        RAISE EXCEPTION 'Duplicate scoped incidents detected';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM incidents
        WHERE application_id IS NULL
          AND status IN ('OPEN', 'INVESTIGATING')
        GROUP BY lower(application), lower(description)
        HAVING COUNT(*) > 1
    ) THEN
        RAISE EXCEPTION 'Duplicate legacy incidents detected';
    END IF;
END $$;

CREATE UNIQUE INDEX uq_incidents_active_scoped_v5
ON incidents (
    application_id,
    incident_source,
    lower(description)
)
WHERE application_id IS NOT NULL
  AND status IN ('OPEN', 'INVESTIGATING');

CREATE UNIQUE INDEX uq_incidents_active_legacy_v5
ON incidents (
    lower(application),
    lower(description)
)
WHERE application_id IS NULL
  AND status IN ('OPEN', 'INVESTIGATING');

DROP INDEX IF EXISTS uq_incidents_active_application_description;

CREATE INDEX IF NOT EXISTS idx_logs_application_timestamp_v5
ON logs (application_id, timestamp DESC);

COMMIT;