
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
import com.aegis.aegis_backend.service.PythonAiService;

@RestController
@RequestMapping("/api/workspace/incidents")
public class WorkspaceIncidentController {

    private final AppUserRepository userRepository;
    private final ApplicationRepository applicationRepository;
    private final IncidentService incidentService;
    private final PythonAiService pythonAiService;

    public WorkspaceIncidentController(
            AppUserRepository userRepository,
            ApplicationRepository applicationRepository,
            IncidentService incidentService,
            PythonAiService pythonAiService) {
        this.userRepository = userRepository;
        this.applicationRepository = applicationRepository;
        this.incidentService = incidentService;
        this.pythonAiService = pythonAiService;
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
        String errorMessage = request.get("errorMessage");

        if (rawApplicationId == null || rawApplicationId.isBlank()
                || title == null || title.isBlank()
                || description == null || description.isBlank()
                || severity == null || severity.isBlank()) {
            return ResponseEntity.badRequest().body(Map.of(
                    "error", "Application, title, description and severity are required"
            ));
        }

        if (jwt == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(Map.of("error", "Authentication required"));
        }

        if (title.length() > 255
                || description.length() > 3000
                || (errorMessage != null && errorMessage.length() > 5000)
                || !java.util.Set.of("LOW", "MEDIUM", "HIGH", "CRITICAL")
                    .contains(severity.trim().toUpperCase(java.util.Locale.ROOT))) {
            return ResponseEntity.badRequest()
                    .body(Map.of("error", "Invalid incident details"));
        }

        Long applicationId;
        try {
            applicationId = Long.parseLong(rawApplicationId.trim());

            if (applicationId <= 0) {
                throw new NumberFormatException();
            }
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

        String predictedSeverity = null;

        // Only trust predictions returned by the internal AI service.
        // Existing clients can still create incidents without error text.
        if (errorMessage != null && !errorMessage.isBlank()
                && application.getName().length() <= 120) {

            try {
                Map<String, Object> prediction =
                        pythonAiService.classifySeverity(
                                application.getName(),
                                errorMessage.trim());

                if (prediction != null
                        && "SUCCESS".equals(prediction.get("status"))) {

                    String candidate = String.valueOf(
                            prediction.get("predicted_severity"));

                    if (java.util.Set.of(
                            "LOW", "MEDIUM", "HIGH", "CRITICAL")
                            .contains(candidate)) {
                        predictedSeverity = candidate;
                    }
                }

            } catch (RuntimeException ex) {
                // AI failure must not prevent manual incident creation.
                predictedSeverity = null;
            }
        }

        try {
            Incident incident = incidentService.createIncident(
                    application.getName(),
                    title,
                    description,
                    errorMessage,
                    predictedSeverity,
                    severity,
                    "OPEN",
                    application
            );

            return ResponseEntity.status(HttpStatus.CREATED).body(incident);

        } catch (IllegalArgumentException ex) {
            return ResponseEntity.badRequest()
                    .body(Map.of("error", ex.getMessage()));
        }
    }


    // Predict severity only for an active application
    // owned by the authenticated user's workspace.
    @PostMapping("/classify")
    public ResponseEntity<?> classifyIncidentSeverity(
            @AuthenticationPrincipal Jwt jwt,
            @RequestBody(required = false) Map<String, String> request) {

        if (request == null) {
            return ResponseEntity.badRequest().body(
                    Map.of("error", "Request body is required"));
        }

        String rawApplicationId = request.get("applicationId");
        String message = request.get("message");

        if (rawApplicationId == null || rawApplicationId.isBlank()
                || message == null || message.isBlank()
                || message.length() > 5000) {
            return ResponseEntity.badRequest().body(
                    Map.of("error",
                            "Valid application ID and message are required"));
        }

        Long applicationId;

        try {
            applicationId = Long.parseLong(rawApplicationId.trim());

            if (applicationId <= 0) {
                throw new NumberFormatException();
            }

        } catch (NumberFormatException ex) {
            return ResponseEntity.badRequest().body(
                    Map.of("error", "Invalid application ID"));
        }

        if (jwt == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(Map.of("error", "Authentication required"));
        }

        AppUser user = userRepository
                .findByUsernameIgnoreCase(jwt.getSubject())
                .orElse(null);

        if (user == null || user.getWorkspace() == null) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("error", "Workspace access is unavailable"));
        }

        Application application = applicationRepository
                .findByIdAndWorkspace_IdAndActiveTrue(
                        applicationId,
                        user.getWorkspace().getId())
                .orElse(null);

        if (application == null) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND)
                    .body(Map.of("error",
                            "Active application not found in your workspace"));
        }

        if (application.getName().length() > 120) {
            return ResponseEntity.badRequest().body(
                    Map.of("error",
                            "Application name exceeds AI service limit"));
        }

        try {
            Map<String, Object> result =
                    pythonAiService.classifySeverity(
                            application.getName(),
                            message.trim());

            if (result == null
                    || !"SUCCESS".equals(result.get("status"))
                    || !java.util.Set.of(
                            "LOW", "MEDIUM", "HIGH", "CRITICAL")
                            .contains(String.valueOf(
                                    result.get("predicted_severity")))) {

                return ResponseEntity.status(
                        HttpStatus.SERVICE_UNAVAILABLE)
                        .body(Map.of("error",
                                "Severity prediction unavailable"));
            }

            return ResponseEntity.ok(result);

        } catch (RuntimeException ex) {
            return ResponseEntity.status(
                    HttpStatus.SERVICE_UNAVAILABLE)
                    .body(Map.of("error",
                            "Severity prediction unavailable"));
        }
    }

}
