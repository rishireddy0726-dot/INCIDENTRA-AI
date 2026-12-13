package com.aegis.aegis_backend.monitoring;

import java.util.Map;
import java.util.LinkedHashMap;
import java.time.LocalDateTime;
import java.time.ZoneOffset;

import org.springframework.stereotype.Service;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import com.aegis.aegis_backend.service.PythonAiService;
import com.aegis.aegis_backend.model.Log;

@Service
public class WebsiteIntelligenceService {

    private final JdbcTemplate jdbc;
    private final PythonAiService ai;
    private final RequestQuotaService quotas;

    public WebsiteIntelligenceService(
            JdbcTemplate jdbc,
            PythonAiService ai,
            RequestQuotaService quotas) {

        this.jdbc = jdbc;
        this.ai = ai;
        this.quotas = quotas;
    }

    private Map<String, Object> monitor(
            Long workspaceId,
            Long monitorId) {

        var rows = jdbc.queryForList(
            """
            SELECT wm.*, a.name AS application_name
            FROM website_monitors wm
            JOIN applications a
                ON a.id = wm.application_id
            WHERE wm.id = ?
              AND a.workspace_id = ?
            """,
            monitorId, workspaceId
        );

        if (rows.isEmpty()) {
            throw new ResponseStatusException(
                HttpStatus.NOT_FOUND,
                "Website monitor not found");
        }

        return rows.getFirst();
    }

    public Map<String, Object> statistics(
            Long workspaceId,
            Long monitorId) {

        var website = monitor(workspaceId, monitorId);

        var stats = jdbc.queryForMap(
            """
            SELECT
                COUNT(*) AS total_checks,

                COUNT(*) FILTER (
                    WHERE result = 'ONLINE'
                ) AS successful_checks,

                COUNT(*) FILTER (
                    WHERE result = 'OFFLINE'
                ) AS failed_checks,

                COUNT(*) FILTER (
                    WHERE result = 'DEGRADED'
                ) AS degraded_checks,

                COUNT(*) FILTER (
                    WHERE result = 'UNKNOWN'
                ) AS unknown_checks,

                AVG(response_time_ms)
                    AS average_response_time,

                MAX(response_time_ms)
                    AS maximum_response_time

            FROM website_monitor_checks

            WHERE monitor_id = ?
              AND checked_at >= ?
            """,
            monitorId,
            LocalDateTime.now(ZoneOffset.UTC)
                .minusHours(24)
        );

        long total =
            ((Number) stats.get("total_checks")).longValue();

        long successful =
            ((Number) stats.get("successful_checks")).longValue();

        long failed =
            ((Number) stats.get("failed_checks")).longValue();

        long degraded =
            ((Number) stats.get("degraded_checks")).longValue();

        long unknown =
            ((Number) stats.get("unknown_checks")).longValue();

        long assessed = total - unknown;

        Double uptime = assessed == 0
            ? null
            : Math.round(
                successful * 10000.0 / assessed
              ) / 100.0;

        Double failureRate = assessed == 0
            ? null
            : Math.round(
                failed * 10000.0 / assessed
              ) / 100.0;

        String risk;

        if (assessed < 3) {
            risk = "NOT_ASSESSED";
        } else if (failureRate >= 30) {
            risk = "HIGH";
        } else if (failureRate >= 10 ||
                   degraded * 100.0 / assessed >= 20) {
            risk = "MEDIUM";
        } else {
            risk = "LOW";
        }

        Map<String, Object> result =
            new LinkedHashMap<>();

        result.put("monitorId", monitorId);
        result.put("application",
            website.get("application_name"));
        result.put("windowHours", 24);
        result.put("totalChecks", total);
        result.put("successfulChecks", successful);
        result.put("failedChecks", failed);
        result.put("degradedChecks", degraded);
        result.put("unknownChecks", unknown);
        result.put("assessedChecks", assessed);
        result.put("uptimePercentage", uptime);
        result.put("failureRate", failureRate);
        result.put("riskLevel", risk);
        result.put("averageResponseTimeMs",
            stats.get("average_response_time"));
        result.put("maximumResponseTimeMs",
            stats.get("maximum_response_time"));
        result.put("healthStatus",
            website.get("health_status"));
        result.put("sslExpiresAt",
            website.get("ssl_expires_at"));
        result.put("monitoringEnabled",
            website.get("monitoring_enabled"));
        result.put("verificationStatus",
            website.get("verification_status"));
        result.put("evidenceSource",
            "EXTERNAL_WEBSITE_MONITORING");
        result.put("riskMethod",
            "OBSERVED_FAILURE_RATE");

        return result;
    }

    public Map<String, Object> analyze(
            Long workspaceId,
            Long monitorId) {

        var website = monitor(workspaceId, monitorId);

        if (!"VERIFIED".equals(
                website.get("verification_status"))) {

            throw new ResponseStatusException(
                HttpStatus.CONFLICT,
                "Website ownership verification required");
        }

        var stats = statistics(workspaceId, monitorId);

        long assessed =
            ((Number) stats.get("assessedChecks"))
                .longValue();

        long failures =
            ((Number) stats.get("failedChecks"))
                .longValue();

        if (assessed < 3) {
            return Map.of(
                "status", "INSUFFICIENT_DATA",
                "message",
                "At least three assessed monitoring checks are required",
                "statistics", stats
            );
        }

        String application =
            String.valueOf(
                website.get("application_name"));

        String evidence =
            "External website monitoring over the last 24 hours. " +
            "Assessed checks: " + assessed +
            "; Failed checks: " + failures +
            "; Degraded checks: " +
                stats.get("degradedChecks") +
            "; Unknown checks: " +
                stats.get("unknownChecks") +
            "; Current health: " +
                stats.get("healthStatus") +
            "; Average response time in milliseconds: " +
                stats.get("averageResponseTimeMs") +
            ". Internal application logs and server metrics are unavailable.";

        quotas.daily("WEBSITE_AI", String.valueOf(workspaceId), 30);

        Log log = new Log();

        log.setApplication(application);
        log.setMessage(evidence);
        log.setLevel(
            failures > 0 ? "ERROR" : "INFO");

        Map<String, Object> result =
            new LinkedHashMap<>();

        result.put("statistics", stats);
        result.put("evidence", evidence);
        result.put("evidenceSource",
            "EXTERNAL_WEBSITE_MONITORING");

        boolean complete = true;

        try {
            result.put(
                "anomalyAnalysis",
                ai.analyzeLogStructured(log, failures)
            );
        } catch (RuntimeException ex) {
            complete = false;
            result.put("anomalyAnalysisStatus",
                "AI_UNAVAILABLE");
        }

        try {
            result.put(
                "failurePrediction",
                ai.predictFailure(
                    application,
                    failures,
                    assessed)
            );
        } catch (RuntimeException ex) {
            complete = false;
            result.put("failurePredictionStatus",
                "AI_UNAVAILABLE");
        }

        try {
            result.put(
                "severityClassification",
                ai.classifySeverity(
                    application,
                    evidence)
            );
        } catch (RuntimeException ex) {
            complete = false;
            result.put("severityClassificationStatus",
                "AI_UNAVAILABLE");
        }

        result.put("status",
            complete ? "ANALYZED" : "PARTIAL_ANALYSIS");

        return result;
    }
}