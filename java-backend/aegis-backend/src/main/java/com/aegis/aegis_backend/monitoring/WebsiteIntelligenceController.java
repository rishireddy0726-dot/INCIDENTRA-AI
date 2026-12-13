package com.aegis.aegis_backend.monitoring;

import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import com.aegis.aegis_backend.respository.AppUserRepository;

@RestController
@RequestMapping("/api/applications/websites")
public class WebsiteIntelligenceController {

    private final WebsiteIntelligenceService intelligence;
    private final AppUserRepository users;

    public WebsiteIntelligenceController(
            WebsiteIntelligenceService intelligence,
            AppUserRepository users) {

        this.intelligence = intelligence;
        this.users = users;
    }

    private Long workspaceId(Jwt jwt) {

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

        return user.getWorkspace().getId();
    }

    @GetMapping("/{monitorId}/statistics")
    public Map<String, Object> statistics(
            @AuthenticationPrincipal Jwt jwt,
            @PathVariable Long monitorId) {

        return intelligence.statistics(
            workspaceId(jwt),
            monitorId);
    }

    @PostMapping("/{monitorId}/analyze")
    public Map<String, Object> analyze(
            @AuthenticationPrincipal Jwt jwt,
            @PathVariable Long monitorId) {

        return intelligence.analyze(
            workspaceId(jwt),
            monitorId);
    }
}