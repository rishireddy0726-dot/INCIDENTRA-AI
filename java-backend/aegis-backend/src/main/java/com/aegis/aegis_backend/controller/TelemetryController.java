package com.aegis.aegis_backend.controller;

import com.aegis.aegis_backend.model.Application;
import com.aegis.aegis_backend.model.Log;
import com.aegis.aegis_backend.service.ApplicationService;
import com.aegis.aegis_backend.service.LogService;
import com.aegis.aegis_backend.service.PythonAiService;
import com.aegis.aegis_backend.service.AutomaticIncidentService;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.Locale;
import java.util.Map;

@RestController
@RequestMapping("/api/ingest")
public class TelemetryController {

    private static final Logger logger =
            LoggerFactory.getLogger(TelemetryController.class);

    private final ApplicationService applicationService;
    private final LogService logService;
    private final PythonAiService pythonAiService;
    private final AutomaticIncidentService automaticIncidentService;

    public TelemetryController(
            ApplicationService applicationService,
            LogService logService,
            PythonAiService pythonAiService,
            AutomaticIncidentService automaticIncidentService) {

        this.applicationService = applicationService;
        this.logService = logService;
        this.pythonAiService = pythonAiService;
        this.automaticIncidentService = automaticIncidentService;
    }

    @PostMapping("/logs")
    public ResponseEntity<Log> ingestLog(
            @RequestHeader("X-API-Key") String apiKey,
            @RequestBody Log log) {

        Application application =
                applicationService.findByApiKey(apiKey);

        Log savedLog = logService.createLog(log, application);

        String level = savedLog.getLevel()
                .trim().toUpperCase(Locale.ROOT);

        if (!level.equals("INFO")) {
            try {
                long failureCount =
                        logService.countRecentFailureEvents(
                                application.getId()
                        );

                Map<String, Object> analysis =
                        pythonAiService.analyzeLogStructured(
                                savedLog,
                                failureCount
                        );

                automaticIncidentService.createFromAnalysis(
                        application,
                        savedLog.getMessage(),
                        analysis
                );

            } catch (Exception ex) {
                logger.error(
                        "Automatic analysis failed for application ID {}. Saved log ID {} remains available.",
                        application.getId(),
                        savedLog.getId(),
                        ex
                );
            }
        }

        return ResponseEntity.ok(savedLog);
    }
}