package com.aegis.aegis_backend.service;

import java.util.List;
import java.util.Map;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

@Service
public class ApplicationIntegrationStatusService {

    private final JdbcTemplate jdbc;

    public ApplicationIntegrationStatusService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public List<Map<String, Object>> list(Long workspaceId) {
        return jdbc.queryForList("""
            SELECT
                a.id AS "id",
                a.name AS "name",
                a.active AS "active",
                a.created_at AS "createdAt",
                CASE
                    WHEN wm.id IS NOT NULL THEN 'WEBSITE'
                    ELSE 'API'
                END AS "integrationType",
                CASE
                    WHEN wm.id IS NOT NULL THEN FALSE
                    ELSE a.active
                END AS "apiKeySupported",
                CASE
                    WHEN wm.id IS NOT NULL THEN
                        CASE
                            WHEN wm.monitoring_enabled
                                THEN 'MONITORING_ENABLED'
                            ELSE 'NOT_MONITORING'
                        END
                    WHEN NOT a.active THEN 'INACTIVE'
                    WHEN telemetry.total_events = 0
                        THEN 'AWAITING_TELEMETRY'
                    ELSE 'TELEMETRY_RECEIVED'
                END AS "connectionStatus",
                telemetry.total_events AS "totalEvents",
                telemetry.last_event_at AS "lastEventAt"
            FROM applications a
            LEFT JOIN website_monitors wm
                ON wm.application_id = a.id
            LEFT JOIN LATERAL (
                SELECT
                    COUNT(*) AS total_events,
                    MAX(l.timestamp) AS last_event_at
                FROM logs l
                WHERE l.application_id = a.id
            ) telemetry ON TRUE
            WHERE a.workspace_id = ?
            ORDER BY a.created_at DESC, a.id DESC
            """, workspaceId);
    }
}