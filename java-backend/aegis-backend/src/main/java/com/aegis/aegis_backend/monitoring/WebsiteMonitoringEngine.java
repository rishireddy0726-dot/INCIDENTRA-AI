package com.aegis.aegis_backend.monitoring;

import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

@Service
public class WebsiteMonitoringEngine {

    private final JdbcTemplate jdbc;
    private final WebsiteProbeService probe;
    private final TransactionTemplate tx;
    private final WebsiteMonitoringEventService events;

    public WebsiteMonitoringEngine(
        JdbcTemplate jdbc,
        WebsiteProbeService probe,
        TransactionTemplate tx,
        WebsiteMonitoringEventService events) {

        this.jdbc = jdbc;
        this.probe = probe;
        this.tx = tx;
        this.events = events;
    }

    private LocalDateTime now() {
        return LocalDateTime.now(ZoneOffset.UTC);
    }

    public void runDueChecks() {

        List<Map<String, Object>> due = jdbc.queryForList(
            """
            SELECT wm.id
            FROM website_monitors wm
            JOIN applications a
                ON a.id = wm.application_id
            WHERE wm.monitoring_enabled = TRUE
              AND wm.verification_status = 'VERIFIED'
                  AND wm.next_verification_at >
                      (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')
              AND EXISTS (
                  SELECT 1
                  FROM app_users u
                  WHERE u.workspace_id = a.workspace_id
                    AND u.email_verified = TRUE
              )
              AND a.active = TRUE
              AND (
                  wm.next_check_at IS NULL
                  OR wm.next_check_at <= ?
              )
            ORDER BY wm.next_check_at NULLS FIRST
            LIMIT 10
            """,
            now()
        );

        for (Map<String, Object> row : due) {

            long monitorId =
                ((Number) row.get("id")).longValue();

            runCheck(monitorId);
        }
    }

    public void runCheck(long monitorId) {

        Map<String, Object> monitor = tx.execute(status -> {

            List<Map<String, Object>> rows = jdbc.queryForList(
                """
                SELECT wm.*
                FROM website_monitors wm
                JOIN applications a
                    ON a.id = wm.application_id
                WHERE wm.id = ?
                  AND wm.monitoring_enabled = TRUE
                  AND wm.verification_status = 'VERIFIED'
                  AND wm.next_verification_at >
                      (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')
                  AND EXISTS (
                  SELECT 1
                  FROM app_users u
                  WHERE u.workspace_id = a.workspace_id
                    AND u.email_verified = TRUE
              )
                  AND a.active = TRUE
                  AND (
                      wm.next_check_at IS NULL
                      OR wm.next_check_at <= ?
                  )
                FOR UPDATE OF wm SKIP LOCKED
                """,
                monitorId, now()
            );

            if (rows.isEmpty()) {
                return null;
            }

            Map<String, Object> row = rows.getFirst();

            int interval =
                ((Number) row.get("interval_seconds"))
                    .intValue();

            interval = Math.max(
                300, Math.min(interval, 86400));

            LocalDateTime scheduledNext =
                now().plusSeconds(interval)
                    .truncatedTo(java.time.temporal.ChronoUnit.MICROS);

            jdbc.update(
                """
                UPDATE website_monitors
                SET next_check_at = ?
                WHERE id = ?
                """,
                scheduledNext,
                monitorId
            );

            row.put(
                "claimed_next_check_at",
                java.sql.Timestamp.valueOf(scheduledNext));

            return row;
        });

        if (monitor == null) {
            return;
        }

        // Network operations run outside the transaction.
        WebsiteProbeService.ProbeResult result =
            probe.probe(
                String.valueOf(monitor.get("website_url"))
            );

        saveResult(monitorId, monitor, result);
    }

    private void saveResult(
        long monitorId,
        Map<String, Object> original,
        WebsiteProbeService.ProbeResult result) {

        tx.executeWithoutResult(transaction -> {

            List<Map<String, Object>> rows = jdbc.queryForList(
                """
                SELECT wm.*
                FROM website_monitors wm
                JOIN applications a
                    ON a.id = wm.application_id
                WHERE wm.id = ?
                  AND wm.monitoring_enabled = TRUE
                  AND wm.verification_status = 'VERIFIED'
                  AND wm.next_verification_at >
                      (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')
                  AND a.active = TRUE
                  AND EXISTS (
                  SELECT 1
                  FROM app_users u
                  WHERE u.workspace_id = a.workspace_id
                    AND u.email_verified = TRUE
              )
                FOR UPDATE OF wm
                """,
                monitorId
            );

            if (rows.isEmpty()) {
                return;
            }

            Map<String, Object> current = rows.getFirst();

            if (!java.util.Objects.equals(
                    original.get("claimed_next_check_at"),
                    current.get("next_check_at"))) {
                return;
            }

            if (!java.util.Objects.equals(
                    original.get("verification_token"),
                    current.get("verification_token"))
                || !java.util.Objects.equals(
                    original.get("website_url"),
                    current.get("website_url"))) {

                return;
            }

            LocalDateTime checkedAt = now();

            LocalDateTime sslExpiry =
                result.sslExpiresAt() == null
                ? null
                : LocalDateTime.ofInstant(
                    result.sslExpiresAt(),
                    ZoneOffset.UTC);

            int failures =
                ((Number) current.get("consecutive_failures"))
                    .intValue();

            int successes =
                ((Number) current.get("consecutive_successes"))
                    .intValue();

            switch (result.result()) {

                case "ONLINE" -> {
                    successes = Math.min(successes + 1, 1000000);
                    failures = 0;
                }

                case "OFFLINE" -> {
                    failures = Math.min(failures + 1, 1000000);
                    successes = 0;
                }

                default -> {
                    failures = 0;
                    successes = 0;
                }
            }

            jdbc.update(
                """
                INSERT INTO website_monitor_checks (
                    monitor_id,
                    checked_at,
                    reachable,
                    http_status,
                    response_time_ms,
                    result,
                    error_category,
                    ssl_expires_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                monitorId,
                checkedAt,
                result.reachable(),
                result.httpStatus(),
                result.responseTimeMs(),
                result.result(),
                result.errorCategory(),
                sslExpiry
            );

            jdbc.update(
                """
                UPDATE website_monitors
                SET health_status = ?,
                    consecutive_failures = ?,
                    consecutive_successes = ?,
                    last_checked_at = ?,
                    last_http_status = ?,
                    last_response_time_ms = ?,
                    ssl_expires_at = ?
                WHERE id = ?
                """,
                result.result(),
                failures,
                successes,
                checkedAt,
                result.httpStatus(),
                result.responseTimeMs(),
                sslExpiry,
                monitorId
            );

            long applicationId =
                ((Number) current.get("application_id"))
                    .longValue();

            events.record(
                applicationId,
                monitorId,
                result,
                failures,
                successes
            );
        });
    }
}