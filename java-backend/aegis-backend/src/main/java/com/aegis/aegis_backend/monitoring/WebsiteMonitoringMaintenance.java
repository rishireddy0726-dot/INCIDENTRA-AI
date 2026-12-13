package com.aegis.aegis_backend.monitoring;

import org.springframework.stereotype.Service;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;

@Service
@ConditionalOnProperty(
    name = "incidentra.website-monitoring.enabled",
    havingValue = "true"
)
public class WebsiteMonitoringMaintenance {

    private final JdbcTemplate jdbc;

    public WebsiteMonitoringMaintenance(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Scheduled(
        fixedDelay = 60000,
        initialDelay = 1000
    )
    @Transactional
    public void expireVerification() {

        jdbc.update("""
            WITH expired AS (
                UPDATE website_monitors
                SET verification_status =
                        'REVERIFICATION_REQUIRED',
                    monitoring_enabled = FALSE,
                    next_check_at = NULL,
                    health_status = 'UNKNOWN'
                WHERE verification_status = 'VERIFIED'
                  AND (
                    next_verification_at IS NULL
                    OR next_verification_at <=
                        (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')
                  )
                RETURNING application_id
            )
            UPDATE applications
            SET active = FALSE
            WHERE id IN (
                SELECT application_id FROM expired
            )
            """);
    }

    @Scheduled(
        fixedDelay = 86400000,
        initialDelay = 60000
    )
    @Transactional
    public void cleanup() {

        jdbc.update("""
            DELETE FROM website_monitor_checks
            WHERE checked_at <
                (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')
                - INTERVAL '90 days'
            """);

        jdbc.update("""
            DELETE FROM incidentra_request_quotas
            WHERE window_start <
                (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')
                - INTERVAL '7 days'
            """);
    }
}