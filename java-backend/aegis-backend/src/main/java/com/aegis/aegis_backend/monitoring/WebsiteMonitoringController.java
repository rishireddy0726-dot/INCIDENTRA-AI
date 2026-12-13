package com.aegis.aegis_backend.monitoring;

import java.util.List;
import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import com.aegis.aegis_backend.model.AppUser;
import com.aegis.aegis_backend.respository.AppUserRepository;

@RestController
@RequestMapping("/api/applications/websites")
public class WebsiteMonitoringController {

    private final WebsiteRegistrationService registration;
    private final AppUserRepository users;
    private final JdbcTemplate jdbc;

    public WebsiteMonitoringController(
            WebsiteRegistrationService registration,
            AppUserRepository users,
            JdbcTemplate jdbc) {

        this.registration = registration;
        this.users = users;
        this.jdbc = jdbc;
    }

    private AppUser currentUser(Jwt jwt) {

        if (jwt == null) {
            throw new ResponseStatusException(
                    HttpStatus.UNAUTHORIZED,
                    "Authentication required"
            );
        }

        AppUser user = users
                .findByUsernameIgnoreCase(jwt.getSubject())
                .orElseThrow(() ->
                    new ResponseStatusException(
                        HttpStatus.UNAUTHORIZED,
                        "User not found"
                    )
                );

        if (user.getWorkspace() == null) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    "Workspace not configured"
            );
        }

        return user;
    }

    public record WebsiteRegistrationRequest(
            String name,
            String websiteUrl,
            String ownerName,
            String organizationName,
            Boolean authorized
    ) {}

    @PostMapping
    public ResponseEntity<Map<String, Object>> register(
            @AuthenticationPrincipal Jwt jwt,
            @RequestBody WebsiteRegistrationRequest request) {

        AppUser user = currentUser(jwt);

        if (request == null) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Website details are required"
            );
        }

        Map<String, Object> result =
                registration.register(
                    user,
                    request.name(),
                    request.websiteUrl(),
                    request.ownerName(),
                    request.organizationName(),
                    Boolean.TRUE.equals(request.authorized())
                );

        return ResponseEntity
                .status(HttpStatus.CREATED)
                .body(result);
    }

    @GetMapping
    public List<Map<String, Object>> list(
            @AuthenticationPrincipal Jwt jwt) {

        Long workspaceId =
                currentUser(jwt).getWorkspace().getId();

        return jdbc.queryForList(
                """
                SELECT
                    wm.id AS "monitorId",
                    a.id AS "applicationId",
                    a.name,
                    wm.website_url AS "websiteUrl",
                    wm.hostname,
                    wm.verification_status AS "verificationStatus",
                    wm.monitoring_enabled AS "monitoringEnabled",
                    wm.health_status AS "healthStatus",
                    wm.interval_seconds AS "intervalSeconds",
                    wm.last_checked_at AS "lastCheckedAt",
                    wm.last_http_status AS "lastHttpStatus",
                    wm.last_response_time_ms AS "lastResponseTimeMs",
                    wm.ssl_expires_at AS "sslExpiresAt",
                    wm.created_at AS "createdAt"
                FROM website_monitors wm
                JOIN applications a
                    ON a.id = wm.application_id
                WHERE a.workspace_id = ?
                ORDER BY wm.created_at DESC
                """,
                workspaceId
        );
    }

    @GetMapping("/{monitorId}")
    public Map<String, Object> details(
            @AuthenticationPrincipal Jwt jwt,
            @PathVariable Long monitorId) {

        Long workspaceId =
                currentUser(jwt).getWorkspace().getId();

        List<Map<String, Object>> records =
                jdbc.queryForList(
                    """
                    SELECT
                        wm.id AS "monitorId",
                        a.id AS "applicationId",
                        a.name,
                        wm.website_url AS "websiteUrl",
                        wm.hostname,
                        wm.owner_name AS "ownerName",
                        wm.organization_name AS "organizationName",
                        wm.verification_status AS "verificationStatus",
                        wm.verification_method AS "verificationMethod",
                        wm.verification_expires_at AS "verificationExpiresAt",
                        wm.verified_at AS "verifiedAt",
                        wm.monitoring_enabled AS "monitoringEnabled",
                        wm.health_status AS "healthStatus",
                        wm.interval_seconds AS "intervalSeconds",
                        wm.last_checked_at AS "lastCheckedAt",
                        wm.last_http_status AS "lastHttpStatus",
                        wm.last_response_time_ms AS "lastResponseTimeMs",
                        wm.ssl_expires_at AS "sslExpiresAt",
                        CASE
                            WHEN wm.verification_status = 'PENDING'
                            THEN wm.verification_token
                            ELSE NULL
                        END AS "dnsRecordValue"
                    FROM website_monitors wm
                    JOIN applications a
                        ON a.id = wm.application_id
                    WHERE wm.id = ?
                      AND a.workspace_id = ?
                    """,
                    monitorId,
                    workspaceId
                );

        if (records.isEmpty()) {
            throw new ResponseStatusException(
                    HttpStatus.NOT_FOUND,
                    "Website monitor not found"
            );
        }

        Map<String, Object> result = records.getFirst();

        if ("PENDING".equals(
                result.get("verificationStatus"))) {

            result.put(
                "dnsRecordName",
                "_incidentra-verification." +
                result.get("hostname")
            );

            result.put("dnsRecordType", "TXT");
        }

        return result;
    }
}