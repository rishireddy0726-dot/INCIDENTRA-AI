package com.aegis.aegis_backend.service;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.Map;

import org.springframework.stereotype.Service;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.transaction.annotation.Transactional;

import com.aegis.aegis_backend.model.Application;
import com.aegis.aegis_backend.model.Workspace;
import com.aegis.aegis_backend.respository.ApplicationRepository;
import com.aegis.aegis_backend.respository.WorkspaceRepository;

@Service
public class ApplicationService {

    private final ApplicationRepository applicationRepository;
    private final WorkspaceRepository workspaceRepository;
    private final JdbcTemplate jdbc;
    private final SecureRandom secureRandom = new SecureRandom();

    public ApplicationService(
            ApplicationRepository applicationRepository,
            WorkspaceRepository workspaceRepository, JdbcTemplate jdbc) {
        this.applicationRepository = applicationRepository;
        this.workspaceRepository = workspaceRepository;
        this.jdbc = jdbc;
    }

    @Transactional
    public Map<String, Object> createApplication(Long workspaceId, String name) {
        if (name == null || name.isBlank()) {
            throw new IllegalArgumentException("Application name is required");
        }

        Workspace workspace = workspaceRepository.findById(workspaceId)
                .orElseThrow(() -> new IllegalArgumentException("Workspace not found"));

        if (applicationRepository.existsByNameIgnoreCaseAndWorkspaceId(name.trim(), workspaceId)) {
            throw new IllegalArgumentException("Application already exists in this workspace");
        }

        byte[] randomBytes = new byte[32];
        secureRandom.nextBytes(randomBytes);

        String apiKey = "inc_" + Base64.getUrlEncoder()
                .withoutPadding()
                .encodeToString(randomBytes);

        Application application = new Application();
        application.setName(name.trim());
        application.setApiKeyHash(hashApiKey(apiKey));
        application.setWorkspace(workspace);

        Application saved = applicationRepository.save(application);

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("id", saved.getId());
        result.put("name", saved.getName());
        result.put("api_key", apiKey);
        result.put("message", "Store this API key securely. It will not be shown again.");

        return result;
    }


    @Transactional
    public Map<String, Object> rotateApiKey(Long workspaceId, Long applicationId) {

        Application application = applicationRepository.findById(applicationId)
                .filter(app -> app.getWorkspace() != null
                        && app.getWorkspace().getId().equals(workspaceId))
                .orElseThrow(() -> new IllegalArgumentException(
                        "Application not found in this workspace"));

        if (isWebsiteOnlyApplication(application.getId())) {
            throw new ResponseStatusException(
                    HttpStatus.FORBIDDEN,
                    "Website-only applications do not support telemetry API keys");
        }

        if (!application.isActive()) {
            throw new ResponseStatusException(
                    HttpStatus.FORBIDDEN,
                    "Inactive applications cannot rotate API keys");
        }

        byte[] randomBytes = new byte[32];
        secureRandom.nextBytes(randomBytes);

        String apiKey = "inc_" + Base64.getUrlEncoder()
                .withoutPadding()
                .encodeToString(randomBytes);

        application.setApiKeyHash(hashApiKey(apiKey));
        applicationRepository.save(application);

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("id", application.getId());
        result.put("name", application.getName());
        result.put("api_key", apiKey);
        result.put("message", "API key rotated successfully.");

        return result;
    }
    public Application findByApiKey(String apiKey) {
        if (apiKey == null || apiKey.isBlank()) {
            throw new IllegalArgumentException("API key is required");
        }

        return applicationRepository.findByApiKeyHash(hashApiKey(apiKey))
                .filter(Application::isActive)
                .filter(app -> !isWebsiteOnlyApplication(app.getId()))
                .orElseThrow(() -> new IllegalArgumentException("Invalid application API key"));
    }

    private boolean isWebsiteOnlyApplication(Long applicationId) {
        Boolean exists = jdbc.queryForObject(
                "SELECT EXISTS (SELECT 1 FROM website_monitors WHERE application_id = ?)",
                Boolean.class,
                applicationId
        );

        return Boolean.TRUE.equals(exists);
    }

    private String hashApiKey(String apiKey) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(
                    digest.digest(apiKey.getBytes(StandardCharsets.UTF_8))
            );
        } catch (Exception exception) {
            throw new IllegalStateException("Unable to hash API key", exception);
        }
    }
}
