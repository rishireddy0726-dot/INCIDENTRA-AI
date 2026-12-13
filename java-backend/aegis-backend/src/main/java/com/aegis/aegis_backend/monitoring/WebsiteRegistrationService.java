package com.aegis.aegis_backend.monitoring;

import java.security.SecureRandom;
import java.util.Base64;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.Map;
import java.time.LocalDateTime;
import java.time.ZoneOffset;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.aegis.aegis_backend.model.Application;
import com.aegis.aegis_backend.model.AppUser;
import com.aegis.aegis_backend.respository.ApplicationRepository;

@Service
public class WebsiteRegistrationService {

    private final WebsiteUrlValidator validator;
    private final ApplicationRepository applications;
    private final JdbcTemplate jdbc;

    private final SecureRandom random =
            new SecureRandom();

    public WebsiteRegistrationService(
            WebsiteUrlValidator validator,
            ApplicationRepository applications,
            JdbcTemplate jdbc) {

        this.validator = validator;
        this.applications = applications;
        this.jdbc = jdbc;
    }

    @Transactional
    public Map<String, Object> register(
            AppUser user,
            String name,
            String websiteUrl,
            String ownerName,
            String organizationName,
            boolean authorized) {

        if (user == null || user.getWorkspace() == null) {
            throw new IllegalArgumentException(
                    "Customer workspace is required"
            );
        }

        if (!authorized) {
            throw new IllegalArgumentException(
                    "Website monitoring authorization is required"
            );
        }

        String safeName = required(
                name, 120, "Application name"
        );

        String safeOwner = required(
                ownerName, 150, "Owner name"
        );

        String safeOrganization =
                organizationName == null
                ? null : organizationName.trim();

        if (safeOrganization != null
                && safeOrganization.length() > 150) {
            throw new IllegalArgumentException(
                    "Organization name is too long"
            );
        }

        var website = validator.validate(websiteUrl);

        Long workspaceId = user.getWorkspace().getId();

        // Serialize registration within the same workspace.
        jdbc.queryForObject(
                "SELECT id FROM workspaces WHERE id = ? FOR UPDATE",
                Long.class,
                workspaceId
        );

        if (applications.existsByNameIgnoreCaseAndWorkspaceId(
                safeName, workspaceId)) {

            throw new IllegalArgumentException(
                    "Application already exists in this workspace"
            );
        }

        Long duplicate = jdbc.queryForObject(
                """
                SELECT COUNT(*)
                FROM website_monitors wm
                JOIN applications a
                    ON a.id = wm.application_id
                WHERE a.workspace_id = ?
                  AND wm.website_url = ?
                """,
                Long.class,
                workspaceId,
                website.url()
        );

        if (duplicate != null && duplicate > 0) {
            throw new IllegalArgumentException(
                    "Website already registered in this workspace"
            );
        }

        Long count = jdbc.queryForObject(
                """
                SELECT COUNT(*)
                FROM website_monitors wm
                JOIN applications a
                    ON a.id = wm.application_id
                WHERE a.workspace_id = ?
                """,
                Long.class,
                workspaceId
        );

        if (count != null && count >= 10) {
            throw new IllegalArgumentException(
                    "Website registration limit reached"
            );
        }

        byte[] keyBytes = new byte[32];
        random.nextBytes(keyBytes);

        Application application = new Application();

        application.setName(safeName);
        application.setWorkspace(user.getWorkspace());

        // Pending websites cannot ingest telemetry.
        application.setActive(false);

        // Preserve the existing non-null API hash schema.
        // No usable API key is issued for URL-only registration.
        application.setApiKeyHash(
                HexFormat.of().formatHex(keyBytes)
        );

        Application saved =
                applications.saveAndFlush(application);

        byte[] tokenBytes = new byte[32];
        random.nextBytes(tokenBytes);

        String token = "incidentra-" +
                Base64.getUrlEncoder()
                    .withoutPadding()
                    .encodeToString(tokenBytes);

        LocalDateTime now =
                LocalDateTime.now(ZoneOffset.UTC);

        LocalDateTime expires =
                now.plusHours(24);

        Long monitorId = jdbc.queryForObject(
                """
                INSERT INTO website_monitors (
                    application_id,
                    website_url,
                    hostname,
                    owner_name,
                    organization_name,
                    authorization_accepted_at,
                    verification_status,
                    verification_token,
                    verification_expires_at,
                    monitoring_enabled,
                    interval_seconds,
                    health_status,
                    created_at
                )
                VALUES (
                    ?, ?, ?, ?, ?, ?,
                    'PENDING', ?, ?,
                    FALSE, 300, 'PENDING', ?
                )
                RETURNING id
                """,
                Long.class,
                saved.getId(),
                website.url(),
                website.hostname(),
                safeOwner,
                safeOrganization,
                now,
                token,
                expires,
                now
        );

        Map<String, Object> result =
                new LinkedHashMap<>();

        result.put("monitorId", monitorId);
        result.put("applicationId", saved.getId());
        result.put("name", safeName);
        result.put("websiteUrl", website.url());
        result.put("hostname", website.hostname());

        result.put("verificationStatus", "PENDING");
        result.put("monitoringEnabled", false);

        result.put(
                "dnsRecordName",
                "_incidentra-verification." +
                website.hostname()
        );

        result.put("dnsRecordType", "TXT");
        result.put("dnsRecordValue", token);
        result.put("verificationExpiresAt", expires);

        return result;
    }

    private String required(
            String value,
            int maxLength,
            String field) {

        if (value == null || value.isBlank()) {
            throw new IllegalArgumentException(
                    field + " is required"
            );
        }

        String normalized = value.trim();

        if (normalized.length() > maxLength) {
            throw new IllegalArgumentException(
                    field + " is too long"
            );
        }

        if (normalized.chars()
                .anyMatch(Character::isISOControl)) {

            throw new IllegalArgumentException(
                    field + " contains invalid characters"
            );
        }

        return normalized;
    }
}