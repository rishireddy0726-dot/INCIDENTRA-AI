package com.aegis.aegis_backend.monitoring;

import java.util.List;
import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import com.aegis.aegis_backend.respository.AppUserRepository;

@RestController
@RequestMapping("/api/applications/websites")
public class WebsiteMonitoringHistoryController {

    private final JdbcTemplate jdbc;
    private final AppUserRepository users;

    public WebsiteMonitoringHistoryController(
        JdbcTemplate jdbc,
        AppUserRepository users) {

        this.jdbc = jdbc;
        this.users = users;
    }

    @GetMapping("/{monitorId}/history")
    public List<Map<String, Object>> history(
        @AuthenticationPrincipal Jwt jwt,
        @PathVariable Long monitorId,
        @RequestParam(defaultValue = "100") int limit) {

        if (jwt == null) {
            throw new ResponseStatusException(
                HttpStatus.UNAUTHORIZED);
        }

        var user = users
            .findByUsernameIgnoreCase(jwt.getSubject())
            .orElseThrow(() ->
                new ResponseStatusException(
                    HttpStatus.UNAUTHORIZED));

        if (user.getWorkspace() == null) {
            throw new ResponseStatusException(
                HttpStatus.CONFLICT,
                "Workspace not configured");
        }

        Long workspaceId = user.getWorkspace().getId();

        Boolean owned = jdbc.queryForObject(
            """
            SELECT EXISTS (
                SELECT 1
                FROM website_monitors wm
                JOIN applications a
                    ON a.id = wm.application_id
                WHERE wm.id = ?
                  AND a.workspace_id = ?
            )
            """,
            Boolean.class,
            monitorId, workspaceId
        );

        if (!Boolean.TRUE.equals(owned)) {
            throw new ResponseStatusException(
                HttpStatus.NOT_FOUND,
                "Website monitor not found");
        }

        int safeLimit = Math.max(1, Math.min(limit, 500));

        return jdbc.queryForList(
            """
            SELECT
                c.id,
                c.checked_at AS "checkedAt",
                c.reachable,
                c.http_status AS "httpStatus",
                c.response_time_ms AS "responseTimeMs",
                c.result,
                c.error_category AS "errorCategory",
                c.ssl_expires_at AS "sslExpiresAt"
            FROM website_monitor_checks c
            JOIN website_monitors wm
                ON wm.id = c.monitor_id
            JOIN applications a
                ON a.id = wm.application_id
            WHERE c.monitor_id = ?
              AND a.workspace_id = ?
            ORDER BY c.checked_at DESC
            LIMIT ?
            """,
            monitorId, workspaceId, safeLimit
        );
    }
}