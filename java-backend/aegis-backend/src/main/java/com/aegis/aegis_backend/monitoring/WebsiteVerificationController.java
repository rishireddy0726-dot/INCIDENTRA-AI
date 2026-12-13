package com.aegis.aegis_backend.monitoring;

import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import com.aegis.aegis_backend.model.AppUser;
import com.aegis.aegis_backend.respository.AppUserRepository;

@RestController
@RequestMapping("/api/applications/websites")
public class WebsiteVerificationController {

    private final WebsiteVerificationService verification;
    private final AppUserRepository users;

    public WebsiteVerificationController(
            WebsiteVerificationService verification,
            AppUserRepository users) {

        this.verification = verification;
        this.users = users;
    }

    private AppUser currentUser(Jwt jwt) {

        if (jwt == null) {
            throw new ResponseStatusException(
                HttpStatus.UNAUTHORIZED,
                "Authentication required");
        }

        AppUser user = users
            .findByUsernameIgnoreCase(jwt.getSubject())
            .orElseThrow(() -> new ResponseStatusException(
                HttpStatus.UNAUTHORIZED,
                "User not found"));

        if (user.getWorkspace() == null) {
            throw new ResponseStatusException(
                HttpStatus.CONFLICT,
                "Workspace not configured");
        }

        return user;
    }

    @PostMapping("/{monitorId}/verify")
    public Map<String, Object> verify(
            @AuthenticationPrincipal Jwt jwt,
            @PathVariable Long monitorId) {

        AppUser user = currentUser(jwt);

        return verification.verify(
            user.getWorkspace().getId(), monitorId);
    }

    @PostMapping("/{monitorId}/renew")
    public Map<String, Object> renew(
            @AuthenticationPrincipal Jwt jwt,
            @PathVariable Long monitorId) {

        AppUser user = currentUser(jwt);

        return verification.renew(
            user.getWorkspace().getId(), monitorId);
    }

    @PostMapping("/{monitorId}/activate")
    public Map<String, Object> activate(
            @AuthenticationPrincipal Jwt jwt,
            @PathVariable Long monitorId) {

        AppUser user = currentUser(jwt);

        return verification.activate(
            user.getId(),
            user.getWorkspace().getId(),
            monitorId);
    }

    @PostMapping("/{monitorId}/pause")
    public Map<String, Object> pause(
            @AuthenticationPrincipal Jwt jwt,
            @PathVariable Long monitorId) {

        AppUser user = currentUser(jwt);

        return verification.pause(
            user.getWorkspace().getId(),
            monitorId);
    }

    @PostMapping("/{monitorId}/resume")
    public Map<String, Object> resume(
            @AuthenticationPrincipal Jwt jwt,
            @PathVariable Long monitorId) {

        AppUser user = currentUser(jwt);

        return verification.activate(
            user.getId(),
            user.getWorkspace().getId(),
            monitorId);
    }
}