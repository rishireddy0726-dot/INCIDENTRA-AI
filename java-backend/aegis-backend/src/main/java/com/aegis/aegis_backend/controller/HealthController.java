package com.aegis.aegis_backend.controller;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

@RestController
public class HealthController {

    @GetMapping("/api/health")
    public Map<String, String> healthCheck() {

        return Map.of(
                "application", "INCIDENTRA AI",
                "status", "RUNNING",
                "message", "System is healthy"
        );
    }
}