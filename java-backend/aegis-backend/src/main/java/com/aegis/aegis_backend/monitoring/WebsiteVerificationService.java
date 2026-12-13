package com.aegis.aegis_backend.monitoring;

import java.security.SecureRandom;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.sql.Timestamp;
import java.util.Base64;
import java.util.Hashtable;
import java.util.List;
import java.util.Map;

import javax.naming.Context;
import javax.naming.NamingEnumeration;
import javax.naming.NamingException;
import javax.naming.directory.Attribute;
import javax.naming.directory.InitialDirContext;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
public class WebsiteVerificationService {

    private final JdbcTemplate jdbc;

    @org.springframework.beans.factory.annotation.Value(
        "${incidentra.website-monitoring.enabled:false}")
    private boolean monitoringAvailable;
    private final SecureRandom random = new SecureRandom();

    public WebsiteVerificationService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    private LocalDateTime now() {
        return LocalDateTime.now(ZoneOffset.UTC);
    }

    private Map<String, Object> monitor(
            Long workspaceId, Long monitorId) {

        List<Map<String, Object>> rows = jdbc.queryForList(
            """
            SELECT wm.*
            FROM website_monitors wm
            JOIN applications a ON a.id = wm.application_id
            WHERE wm.id = ? AND a.workspace_id = ?
            FOR UPDATE OF wm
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

    private boolean matchesTxt(String hostname, String expected)
            throws NamingException {

        Hashtable<String, String> env = new Hashtable<>();

        env.put(Context.INITIAL_CONTEXT_FACTORY,
                "com.sun.jndi.dns.DnsContextFactory");

        env.put(Context.PROVIDER_URL, "dns:");
        env.put("com.sun.jndi.dns.timeout.initial", "2000");
        env.put("com.sun.jndi.dns.timeout.retries", "1");

        InitialDirContext context = new InitialDirContext(env);

        try {
            Attribute records = context.getAttributes(
                "_incidentra-verification." + hostname + ".",
                new String[]{"TXT"}
            ).get("TXT");

            if (records == null) {
                return false;
            }

            NamingEnumeration<?> values = records.getAll();

            try {
                while (values.hasMore()) {
                    String value = String.valueOf(values.next());

                    if (value.equals(expected)
                            || value.equals("\"" + expected + "\"")) {
                        return true;
                    }
                }
            } finally {
                values.close();
            }

            return false;
        } finally {
            context.close();
        }
    }

    @Transactional
    public Map<String, Object> renew(
            Long workspaceId, Long monitorId) {

        Map<String, Object> row = monitor(workspaceId, monitorId);

        if (!"PENDING".equals(row.get("verification_status")) &&
            !"REVERIFICATION_REQUIRED".equals(row.get("verification_status"))) {
            throw new ResponseStatusException(
                HttpStatus.CONFLICT,
                "Only pending challenges can be renewed");
        }

        LocalDateTime expires =
            ((Timestamp) row.get("verification_expires_at"))
                .toLocalDateTime();

        if (expires.minusHours(24).plusMinutes(1).isAfter(now())) {
            throw new ResponseStatusException(
                HttpStatus.TOO_MANY_REQUESTS,
                "Wait one minute before renewing");
        }

        byte[] bytes = new byte[32];
        random.nextBytes(bytes);

        String token = "incidentra-" +
            Base64.getUrlEncoder()
                .withoutPadding()
                .encodeToString(bytes);

        LocalDateTime expiry = now().plusHours(24);

        jdbc.update(
            """
            UPDATE website_monitors
            SET verification_status = 'PENDING',
                verification_token = ?,
                verification_expires_at = ?
            WHERE id = ?
            """,
            token, expiry, monitorId
        );

        return Map.of(
            "monitorId", monitorId,
            "verificationStatus", "PENDING",
            "dnsRecordName",
                "_incidentra-verification." + row.get("hostname"),
            "dnsRecordType", "TXT",
            "dnsRecordValue", token,
            "verificationExpiresAt", expiry
        );
    }

    @Transactional
    public Map<String, Object> verify(
            Long workspaceId, Long monitorId) {

        Map<String, Object> row = monitor(workspaceId, monitorId);

        if ("VERIFIED".equals(row.get("verification_status"))) {

            Timestamp validUntil =
                (Timestamp) row.get("next_verification_at");

            if (validUntil == null ||
                !validUntil.toLocalDateTime().isAfter(now())) {

                throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    "Domain verification expired. Reverification required");
            }

            return Map.of(
                "verificationStatus", "VERIFIED",
                "monitoringEnabled",
                    row.get("monitoring_enabled"));
        }

        if (!"PENDING".equals(row.get("verification_status")) &&
            !"REVERIFICATION_REQUIRED".equals(row.get("verification_status"))) {
            throw new ResponseStatusException(
                HttpStatus.CONFLICT,
                "Website is not pending verification");
        }

        LocalDateTime expires =
            ((Timestamp) row.get("verification_expires_at"))
                .toLocalDateTime();

        if (!expires.isAfter(now())) {
            throw new ResponseStatusException(
                HttpStatus.CONFLICT,
                "Challenge expired. Renew the challenge.");
        }

        Timestamp lastAttempt =
            (Timestamp) row.get("last_verification_attempt_at");

        if (lastAttempt != null &&
            lastAttempt.toLocalDateTime()
                .plusMinutes(1).isAfter(now())) {

            throw new ResponseStatusException(
                HttpStatus.TOO_MANY_REQUESTS,
                "Wait one minute before retrying");
        }

        jdbc.update(
            """
            UPDATE website_monitors
            SET last_verification_attempt_at = ?
            WHERE id = ?
            """,
            now(), monitorId
        );

        boolean matched;

        try {
            matched = matchesTxt(
                String.valueOf(row.get("hostname")),
                String.valueOf(row.get("verification_token"))
            );
        } catch (NamingException ex) {
            matched = false;
        }

        if (!matched) {
            return Map.of(
                "verificationStatus", "PENDING",
                "monitoringEnabled", false,
                "message",
                    "Matching DNS TXT record not found or DNS unavailable"
            );
        }

        if (!expires.isAfter(now())) {
            return Map.of(
                "verificationStatus", "PENDING",
                "monitoringEnabled", false,
                "message", "Challenge expired"
            );
        }

        jdbc.update(
            """
            UPDATE website_monitors
            SET verification_status = 'VERIFIED',
                verification_method = 'DNS',
                verified_at = ?,
                last_verified_at = ?,
                next_verification_at = ?
            WHERE id = ?
            """,
            now(), now(), now().plusDays(7), monitorId
        );

        return Map.of(
            "verificationStatus", "VERIFIED",
            "monitoringEnabled", false,
            "message", "Domain control verified"
        );
    }

    @Transactional
    public Map<String, Object> activate(
            Long userId, Long workspaceId, Long monitorId) {

        Map<String, Object> row = monitor(workspaceId, monitorId);

        Boolean emailVerified = jdbc.queryForObject(
            """
            SELECT email_verified
            FROM app_users
            WHERE id = ? AND workspace_id = ?
            """,
            Boolean.class, userId, workspaceId
        );

        if (!Boolean.TRUE.equals(emailVerified)) {
            throw new ResponseStatusException(
                HttpStatus.FORBIDDEN,
                "Verify your email before activating monitoring");
        }

        if (!"VERIFIED".equals(row.get("verification_status"))
                || row.get("verified_at") == null) {

            throw new ResponseStatusException(
                HttpStatus.FORBIDDEN,
                "Verify website ownership first");
        }

        Timestamp freshUntil =
            (Timestamp) row.get("next_verification_at");

        if (freshUntil == null ||
            !freshUntil.toLocalDateTime().isAfter(now())) {

            throw new ResponseStatusException(
                HttpStatus.CONFLICT,
                "Domain verification has expired");
        }

        if (!monitoringAvailable) {
            throw new ResponseStatusException(
                HttpStatus.SERVICE_UNAVAILABLE,
                "Monitoring engine is not enabled yet");
        }

        if (Boolean.TRUE.equals(row.get("monitoring_enabled"))) {
            return Map.of(
                "monitorId", monitorId,
                "monitoringEnabled", true,
                "status", "ALREADY_ACTIVE");
        }

        jdbc.update(
            """
            UPDATE applications
            SET active = TRUE
            WHERE id = ? AND workspace_id = ?
            """,
            row.get("application_id"), workspaceId
        );

        jdbc.update(
            """
            UPDATE website_monitors
            SET monitoring_enabled = TRUE,
                health_status = 'PENDING',
                consecutive_failures = 0,
                consecutive_successes = 0,
                next_check_at = ?
            WHERE id = ?
            """,
            now(), monitorId
        );

        return Map.of(
            "monitorId", monitorId,
            "monitoringEnabled", true,
            "status", "ACTIVE");
    }

    @Transactional
    public Map<String, Object> pause(
            Long workspaceId, Long monitorId) {

        Map<String, Object> row =
            monitor(workspaceId, monitorId);

        jdbc.update(
            """
            UPDATE website_monitors
            SET monitoring_enabled = FALSE,
                next_check_at = NULL,
                health_status = 'UNKNOWN'
            WHERE id = ?
            """,
            monitorId
        );

        jdbc.update(
            """
            UPDATE applications
            SET active = FALSE
            WHERE id = ? AND workspace_id = ?
            """,
            row.get("application_id"), workspaceId
        );

        return Map.of(
            "monitorId", monitorId,
            "monitoringEnabled", false,
            "status", "PAUSED");
    }
}