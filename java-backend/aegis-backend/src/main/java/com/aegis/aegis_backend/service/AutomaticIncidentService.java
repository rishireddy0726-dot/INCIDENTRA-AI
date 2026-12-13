
package com.aegis.aegis_backend.service;

import com.aegis.aegis_backend.model.Application;
import com.aegis.aegis_backend.model.Incident;
import com.aegis.aegis_backend.respository.IncidentRepository;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;

@Service
public class AutomaticIncidentService {

    private static final List<String> ACTIVE_STATUSES =
            List.of("OPEN", "INVESTIGATING");

    private final IncidentRepository incidentRepository;

    public AutomaticIncidentService(
            IncidentRepository incidentRepository) {
        this.incidentRepository = incidentRepository;
    }

    @Transactional
    public Optional<Incident> createFromAnalysis(
            Application application,
            String logMessage,
            Map<String, Object> analysis) {

        if (application == null || !application.isActive()
                || application.getId() == null) {
            return Optional.empty();
        }

        if (analysis == null
                || !Boolean.TRUE.equals(analysis.get("anomaly"))) {
            return Optional.empty();
        }

        String severity = String.valueOf(
                analysis.getOrDefault("risk_level", "LOW")
        ).trim().toUpperCase(Locale.ROOT);

        if (!severity.equals("HIGH")
                && !severity.equals("CRITICAL")) {
            return Optional.empty();
        }

        String safeMessage = logMessage == null
                ? "Unspecified application failure"
                : logMessage.trim();

        if (safeMessage.length() > 2000) {
            safeMessage = safeMessage.substring(0, 2000);
        }

        String description = "[AUTOMATIC] " + safeMessage;

        Optional<Incident> existing =
                incidentRepository
                        .findFirstByApplicationEntity_IdAndDescriptionIgnoreCaseAndStatusInOrderByCreatedAtDesc(
                                application.getId(),
                                description,
                                ACTIVE_STATUSES
                        );

        if (existing.isPresent()) {
            Incident incident = existing.get();

            if (severity.equals("CRITICAL")
                    && !"CRITICAL".equalsIgnoreCase(
                            incident.getSeverity())) {

                incident.setSeverity("CRITICAL");
                incident.setPredictedSeverity("CRITICAL");
                incident.setErrorMessage(safeMessage);
                incident.setTitle(
                        "AI-detected CRITICAL application anomaly"
                );

                return Optional.of(
                        incidentRepository.save(incident)
                );
            }

            return existing;
        }

        Incident incident = new Incident();
        incident.setApplication(application.getName());
        incident.setApplicationEntity(application);
        incident.setTitle(
                "AI-detected " + severity + " application anomaly"
        );
        incident.setDescription(description);
        incident.setErrorMessage(safeMessage);
        incident.setPredictedSeverity(severity);
        incident.setSeverity(severity);
        incident.setStatus("OPEN");

        return Optional.of(incidentRepository.save(incident));
    }
}
