package com.aegis.aegis_backend.controller;

import java.util.List;
import java.util.Map;

import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

import com.aegis.aegis_backend.model.AppUser;
import com.aegis.aegis_backend.model.Application;
import com.aegis.aegis_backend.respository.AppUserRepository;
import com.aegis.aegis_backend.respository.ApplicationRepository;
import com.aegis.aegis_backend.service.ApplicationService;

@RestController
@RequestMapping("/api/applications")
public class ApplicationController {

    private final AppUserRepository userRepository;
    private final ApplicationRepository applicationRepository;
    private final ApplicationService applicationService;

    public ApplicationController(
            AppUserRepository userRepository,
            ApplicationRepository applicationRepository,
            ApplicationService applicationService) {
        this.userRepository = userRepository;
        this.applicationRepository = applicationRepository;
        this.applicationService = applicationService;
    }

    private AppUser getCurrentUser(Jwt jwt) {
        return userRepository.findByUsernameIgnoreCase(jwt.getSubject())
                .orElseThrow(() -> new IllegalArgumentException("User not found"));
    }

    @PostMapping
    public ResponseEntity<Map<String, Object>> createApplication(
            @AuthenticationPrincipal Jwt jwt,
            @RequestBody Map<String, String> request) {

        AppUser user = getCurrentUser(jwt);

        if (user.getWorkspace() == null) {
            throw new IllegalStateException("User workspace is not configured");
        }

        Map<String, Object> result = applicationService.createApplication(
                user.getWorkspace().getId(),
                request.get("name")
        );

        return ResponseEntity.ok(result);
    }

    @GetMapping
    public ResponseEntity<List<Map<String, Object>>> getApplications(
            @AuthenticationPrincipal Jwt jwt) {

        AppUser user = getCurrentUser(jwt);

        if (user.getWorkspace() == null) {
            throw new IllegalStateException("User workspace is not configured");
        }

        List<Map<String, Object>> result =
                applicationRepository.findByWorkspaceId(user.getWorkspace().getId())
                        .stream()
                        .map(app -> Map.<String, Object>of(
                                "id", app.getId(),
                                "name", app.getName(),
                                "active", app.isActive(),
                                "createdAt", app.getCreatedAt()
                        ))
                        .toList();

        return ResponseEntity.ok(result);
    }

    @PatchMapping("/{applicationId}/api-key")
    public ResponseEntity<Map<String, Object>> rotateApiKey(
            @AuthenticationPrincipal Jwt jwt,
            @PathVariable Long applicationId) {

        AppUser user = getCurrentUser(jwt);

        if (user.getWorkspace() == null) {
            throw new IllegalStateException("User workspace is not configured");
        }

        Map<String, Object> result = applicationService.rotateApiKey(
                user.getWorkspace().getId(),
                applicationId
        );

        return ResponseEntity.ok(result);
    }
}
