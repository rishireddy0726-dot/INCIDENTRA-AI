package com.aegis.aegis_backend.monitoring;

import java.time.LocalDateTime;
import java.time.ZoneOffset;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

@Service
public class RequestQuotaService {

    private final JdbcTemplate jdbc;

    public RequestQuotaService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public void daily(String scope, String subject, int limit) {

        LocalDateTime window = LocalDateTime.now(ZoneOffset.UTC)
            .toLocalDate().atStartOfDay();

        int changed = jdbc.update("""
            INSERT INTO incidentra_request_quotas
                (quota_scope, subject_key, window_start, request_count)
            VALUES (?, ?, ?, 1)
            ON CONFLICT (quota_scope, subject_key, window_start)
            DO UPDATE SET request_count =
                incidentra_request_quotas.request_count + 1
            WHERE incidentra_request_quotas.request_count < ?
            """, scope, subject, window, limit);

        if (changed == 0) {
            throw new ResponseStatusException(
                HttpStatus.TOO_MANY_REQUESTS,
                "Daily request limit reached");
        }
    }
}