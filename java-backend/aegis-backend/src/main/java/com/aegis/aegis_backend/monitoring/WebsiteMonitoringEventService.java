package com.aegis.aegis_backend.monitoring;

import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.time.Instant;
import java.time.Duration;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.annotation.Propagation;

@Service
public class WebsiteMonitoringEventService {

    private final JdbcTemplate jdbc;

    public WebsiteMonitoringEventService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    private LocalDateTime now() {
        return LocalDateTime.now(ZoneOffset.UTC);
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public void record(
            long applicationId,
            long monitorId,
            WebsiteProbeService.ProbeResult result,
            int failures,
            int successes) {

        String application = jdbc.queryForObject(
            "SELECT name FROM applications WHERE id = ?",
            String.class,
            applicationId
        );

        String prefix = "[WEBSITE MONITOR #" + monitorId + "] ";

        String details =
            prefix +
            "External website check: " + result.result() +
            "; HTTP status: " +
            (result.httpStatus() == null
                ? "unavailable" : result.httpStatus()) +
            "; Response time: " +
            (result.responseTimeMs() == null
                ? "unavailable" : result.responseTimeMs() + " ms") +
            "; Error category: " +
            (result.errorCategory() == null
                ? "none" : result.errorCategory());

        String level = switch (result.result()) {
            case "OFFLINE" ->
                failures >= 3 ? "CRITICAL" : "ERROR";
            case "DEGRADED", "UNKNOWN" -> "WARNING";
            default -> "INFO";
        };

        if ("ONLINE".equals(result.result()) &&
            result.responseTimeMs() != null &&
            result.responseTimeMs() >= 3000) {

            level = "WARNING";
            details += "; Slow external response";
        }

        log(applicationId, application, level, details);

        String outageKey = prefix + "Website availability failure";
        String sslKey = prefix + "SSL certificate nearing expiration";

        // UNKNOWN represents an inconclusive check,
        // not proof that the customer website is down.
        if ("OFFLINE".equals(result.result()) &&
            failures >= 2) {

            incident(
                applicationId,
                application,
                outageKey,
                "Website availability failure",
                details,
                failures >= 3 ? "CRITICAL" : "HIGH"
            );
        }

        // Require two consecutive successful checks
        // before automatically resolving an outage.
        if ("ONLINE".equals(result.result()) &&
            successes >= 2) {

            int resolved = resolve(applicationId, outageKey);

            if (resolved > 0) {
                log(
                    applicationId,
                    application,
                    "INFO",
                    prefix +
                    "Website recovery confirmed by two consecutive successful checks"
                );
            }
        }

        if (result.sslExpiresAt() != null) {

            long days = Duration.between(
                Instant.now(),
                result.sslExpiresAt()
            ).toDays();

            if (days <= 14) {

                String severity = days <= 3 ? "HIGH" : "MEDIUM";

                String sslDetails =
                    prefix +
                    "TLS certificate expires at " +
                    result.sslExpiresAt() +
                    "; Remaining whole days: " + days;

                log(
                    applicationId,
                    application,
                    "WARNING",
                    sslDetails
                );

                incident(
                    applicationId,
                    application,
                    sslKey,
                    "SSL certificate expiry warning",
                    sslDetails,
                    severity
                );

            } else {
                int resolved = resolve(applicationId, sslKey);

                if (resolved > 0) {
                    log(
                        applicationId,
                        application,
                        "INFO",
                        prefix +
                        "TLS certificate expiry condition cleared"
                    );
                }
            }
        }
    }

    private void log(
            long applicationId,
            String application,
            String level,
            String message) {

        jdbc.update(
            """
            INSERT INTO logs (
                application_id,
                application,
                level,
                message,
                timestamp
            )
            VALUES (?, ?, ?, ?, ?)
            """,
            applicationId,
            application,
            level,
            message,
            now()
        );
    }

    private void incident(
            long applicationId,
            String application,
            String description,
            String title,
            String evidence,
            String severity) {

        var existing = jdbc.queryForList(
            """
            SELECT id, severity
            FROM incidents
            WHERE application_id = ?
              AND description = ?
              AND incident_source = 'WEBSITE_MONITOR'
              AND status IN ('OPEN', 'INVESTIGATING')
            ORDER BY created_at DESC
            LIMIT 1
            FOR UPDATE
            """,
            applicationId,
            description
        );

        if (!existing.isEmpty()) {

            var row = existing.getFirst();

            String previous =
                String.valueOf(row.get("severity"));

            String finalSeverity =
                rank(severity) > rank(previous)
                    ? severity : previous;

            jdbc.update(
                """
                UPDATE incidents
                SET severity = ?,
                    error_message = ?,
                    updated_at = ?
                WHERE id = ?
                """,
                finalSeverity,
                evidence,
                now(),
                row.get("id")
            );

            return;
        }

        jdbc.update(
            """
            INSERT INTO incidents (
                application_id,
                application,
                title,
                description,
                error_message,
                severity,
                status,
                created_at,
                updated_at, incident_source
            )
            VALUES (?, ?, ?, ?, ?, ?, 'OPEN', ?, ?, 'WEBSITE_MONITOR')
            """,
            applicationId,
            application,
            title,
            description,
            evidence,
            severity,
            now(),
            now()
        );
    }

    private int resolve(
            long applicationId,
            String description) {

        return jdbc.update(
            """
            UPDATE incidents
            SET status = 'RESOLVED',
                updated_at = ?
            WHERE application_id = ?
              AND description = ?
              AND incident_source = 'WEBSITE_MONITOR'
              AND status IN ('OPEN', 'INVESTIGATING')
            """,
            now(),
            applicationId,
            description
        );
    }

    private int rank(String severity) {

        return switch (severity) {
            case "CRITICAL" -> 4;
            case "HIGH" -> 3;
            case "MEDIUM" -> 2;
            default -> 1;
        };
    }
}