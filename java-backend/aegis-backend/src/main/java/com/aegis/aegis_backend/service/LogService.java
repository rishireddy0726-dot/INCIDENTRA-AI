package com.aegis.aegis_backend.service;

import com.aegis.aegis_backend.model.Log;
import com.aegis.aegis_backend.model.Application;
import com.aegis.aegis_backend.respository.LogRepository;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Locale;

@Service
public class LogService {

    private static final List<String> VALID_LEVELS =
            List.of("INFO", "WARNING", "ERROR", "CRITICAL");

    private static final List<String> FAILURE_LEVELS =
            List.of("ERROR", "CRITICAL");

    private final LogRepository logRepository;

    public LogService(LogRepository logRepository) {
        this.logRepository = logRepository;
    }

    // CREATE LOG
    public Log createLog(Log log, Application application) {

        if (application == null || !application.isActive()) {
            throw new IllegalArgumentException("Invalid or inactive application");
        }

        log.setApplicationEntity(application);
        log.setApplication(application.getName());

        return createLog(log);
    }

    public Log createLog(Log log) {

        if (log == null) {
            throw new IllegalArgumentException("Log request cannot be empty");
        }

        validateApplication(log.getApplication());

        if (log.getLevel() == null || log.getLevel().isBlank()) {
            throw new IllegalArgumentException("Log level is required");
        }

        if (log.getMessage() == null || log.getMessage().isBlank()) {
            throw new IllegalArgumentException("Log message is required");
        }

        String normalizedLevel =
                log.getLevel().trim().toUpperCase(Locale.ROOT);

        if (!VALID_LEVELS.contains(normalizedLevel)) {
            throw new IllegalArgumentException(
                    "Invalid log level. Allowed values: " + VALID_LEVELS
            );
        }

        if (normalizedLevel.length() > 20) {
            throw new IllegalArgumentException(
                    "Log level cannot exceed 20 characters"
            );
        }

        if (log.getMessage().length() > 2000) {
            throw new IllegalArgumentException(
                    "Log message cannot exceed 2000 characters"
            );
        }

        log.setLevel(normalizedLevel);
        log.setApplication(log.getApplication().trim());

        // Store timestamp explicitly in UTC
        log.setTimestamp(LocalDateTime.now(ZoneOffset.UTC));

        return logRepository.save(log);
    }

    // PAGINATED LOG RETRIEVAL
    public Page<Log> getLogs(Pageable pageable) {

        if (pageable == null) {
            throw new IllegalArgumentException(
                    "Pagination information is required"
            );
        }

        return logRepository.findAll(pageable);
    }

    // EXISTING LOG RETRIEVAL
    public List<Log> getAllLogs() {
        return logRepository.findAll();
    }
    // COUNT ALL LOGS IN DATABASE
public long countAllLogs() {
    return logRepository.count();
}

    public Log getLogById(Long id) {

        if (id == null || id <= 0) {
            throw new IllegalArgumentException("Invalid log ID");
        }

        return logRepository.findById(id)
                .orElseThrow(() ->
                        new IllegalArgumentException(
                                "Log not found with ID: " + id
                        )
                );
    }

    public List<Log> getLogsByLevel(String level) {

        if (level == null || level.isBlank()) {
            throw new IllegalArgumentException("Log level is required");
        }

        String normalizedLevel =
                level.trim().toUpperCase(Locale.ROOT);

        if (!VALID_LEVELS.contains(normalizedLevel)) {
            throw new IllegalArgumentException("Invalid log level");
        }

        return logRepository.findByLevelIgnoreCase(normalizedLevel);
    }

    // FAILURE COUNTS

    public long countRecentFailureEvents(Long applicationId) {
        if (applicationId == null || applicationId <= 0) {
            throw new IllegalArgumentException("Invalid application ID");
        }

        LocalDateTime twoMinutesAgo =
                LocalDateTime.now(ZoneOffset.UTC).minusMinutes(2);

        return logRepository
                .countByApplicationEntity_IdAndLevelInAndTimestampAfter(
                        applicationId,
                        List.of("WARNING", "ERROR", "CRITICAL"),
                        twoMinutesAgo
                );
    }

    public long countApplicationFailures(String application) {

        validateApplication(application);

        LocalDateTime twoMinutesAgo =
                LocalDateTime.now(ZoneOffset.UTC).minusMinutes(2);

        return logRepository.countByApplicationAndLevelInAndTimestampAfter(
                application.trim(),
                FAILURE_LEVELS,
                twoMinutesAgo
        );
    }

    public long countTotalLogs(String application) {

        validateApplication(application);

        return logRepository.countByApplication(application.trim());
    }

    public long countAllApplicationFailures(String application) {

        validateApplication(application);

        return logRepository.countByApplicationAndLevelIn(
                application.trim(),
                FAILURE_LEVELS
        );
    }

    // RECENT LOGS
    public List<Log> getRecentLogs(String application) {

        validateApplication(application);

        return logRepository.findTop10ByApplicationOrderByTimestampDesc(
                application.trim()
        );
    }

    // APPLICATION HISTORY
    public List<Log> getApplicationHistory(String application) {

        validateApplication(application);

        return logRepository.findByApplicationOrderByTimestampDesc(
                application.trim()
        );
    }

    // COMMON VALIDATION
    private void validateApplication(String application) {

        if (application == null || application.isBlank()) {
            throw new IllegalArgumentException(
                    "Application name is required"
            );
        }

        if (application.trim().length() > 150) {
            throw new IllegalArgumentException(
                    "Application name cannot exceed 150 characters"
            );
        }
    }
}
