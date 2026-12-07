package com.aegis.aegis_backend.controller;

import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

import com.aegis.aegis_backend.model.AppUser;
import com.aegis.aegis_backend.model.Application;
import com.aegis.aegis_backend.model.Incident;
import com.aegis.aegis_backend.respository.AppUserRepository;
import com.aegis.aegis_backend.respository.ApplicationRepository;
import com.aegis.aegis_backend.service.IncidentService;

@RestController
@RequestMapping("/api/workspace/incidents")
public class WorkspaceIncidentController {

    private final AppUserRepository userRepository;
    private final ApplicationRepository applicationRepository;
    private final IncidentService incidentService;

    public WorkspaceIncidentController(
            AppUserRepository userRepository,
            ApplicationRepository applicationRepository,
            IncidentService incidentService) {
        this.userRepository = userRepository;
        this.applicationRepository = applicationRepository;
        this.incidentService = incidentService;
    }

    @PostMapping
    public ResponseEntity<?> createIncident(
            @AuthenticationPrincipal Jwt jwt,
            @RequestBody(required = false) Map<String, String> request) {

        if (request == null) {
            return ResponseEntity.badRequest()
                    .body(Map.of("error", "Request body is required"));
        }

        String rawApplicationId = request.get("applicationId");
        String title = request.get("title");
        String description = request.get("description");
        String severity = request.get("severity");

        if (rawApplicationId == null || rawApplicationId.isBlank()
                || title == null || title.isBlank()
                || description == null || description.isBlank()
                || severity == null || severity.isBlank()) {
            return ResponseEntity.badRequest().body(Map.of(
                    "error", "Application, title, description and severity are required"
            ));
        }

        Long applicationId;
        try {
            applicationId = Long.parseLong(rawApplicationId);
        } catch (NumberFormatException ex) {
            return ResponseEntity.badRequest()
                    .body(Map.of("error", "Invalid application ID"));
        }

        AppUser user = userRepository
                .findByUsernameIgnoreCase(jwt.getSubject())
                .orElse(null);

        if (user == null || user.getWorkspace() == null) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("error", "Workspace access is unavailable"));
        }

        Long workspaceId = user.getWorkspace().getId();

        Application application = applicationRepository
                .findByIdAndWorkspace_IdAndActiveTrue(applicationId, workspaceId)
                .orElse(null);

        if (application == null) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of(
                    "error", "Active application not found in your workspace"
            ));
        }

        try {
            Incident incident = incidentService.createIncident(
                    application.getName(),
                    title,
                    description,
                    severity,
                    application
            );

            return ResponseEntity.status(HttpStatus.CREATED).body(incident);

        } catch (IllegalArgumentException ex) {
            return ResponseEntity.badRequest()
                    .body(Map.of("error", ex.getMessage()));
        }
    }
}