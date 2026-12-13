package com.aegis.aegis_backend.monitoring;

import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable(named = "V5_RUN_DB_TESTS", matches = "true")
class WebsiteMonitoringLifecycleTest {

    @Test
    void completeMonitoringLifecycle() {

        String password = System.getenv("V5_TEST_DB_PASSWORD");

        assertNotNull(password, "Isolated database password required");

        var ds = new DriverManagerDataSource(
            System.getenv("V5_TEST_DB_URL"),
            "incidentra_v5",
            password
        );

        var jdbc = new JdbcTemplate(ds);

        assertEquals(
            "incidentra_v5_test",
            jdbc.queryForObject(
                "SELECT current_database()", String.class)
        );

        var tx = new TransactionTemplate(
            new DataSourceTransactionManager(ds));

        var probe = mock(WebsiteProbeService.class);

        var events = new WebsiteMonitoringEventService(jdbc);

        var engine = new WebsiteMonitoringEngine(
            jdbc, probe, tx, events);

        tx.executeWithoutResult(transaction -> {

            try {

                String tag = UUID.randomUUID().toString();

                Long workspace = jdbc.queryForObject("""
                    INSERT INTO workspaces(name, created_at)
                    VALUES (?, CURRENT_TIMESTAMP)
                    RETURNING id
                    """, Long.class, "Lifecycle test " + tag);

                jdbc.update("""
                    INSERT INTO app_users(
                        username, email, password, role,
                        workspace_id, email_verified, created_at)
                    VALUES (?, ?, ?, 'USER', ?, TRUE,
                            CURRENT_TIMESTAMP)
                    """,
                    "test-" + tag,
                    tag + "@example.invalid",
                    "DISABLED_TEST_ACCOUNT",
                    workspace);

                Long app = jdbc.queryForObject("""
                    INSERT INTO applications(
                        name, active, api_key_hash,
                        workspace_id, created_at)
                    VALUES (?, TRUE, ?, ?, CURRENT_TIMESTAMP)
                    RETURNING id
                    """,
                    Long.class,
                    "Lifecycle test " + tag,
                    tag.replace("-", "") + tag.replace("-", ""),
                    workspace);

                String url = "https://example.invalid";

                Long monitor = jdbc.queryForObject("""
                    INSERT INTO website_monitors(
                        application_id, website_url, hostname,
                        owner_name, authorization_accepted_at,
                        verification_status, verification_method,
                        verification_token, verification_expires_at,
                        verified_at, last_verified_at,
                        next_verification_at, monitoring_enabled,
                        next_check_at)
                    VALUES (
                        ?, ?, 'example.invalid',
                        'TEST FIXTURE', CURRENT_TIMESTAMP,
                        'VERIFIED', 'DNS', ?,
                        CURRENT_TIMESTAMP + INTERVAL '1 day',
                        CURRENT_TIMESTAMP, CURRENT_TIMESTAMP,
                        CURRENT_TIMESTAMP + INTERVAL '7 days',
                        TRUE, NULL)
                    RETURNING id
                    """,
                    Long.class, app, url, tag);

                var offline = new WebsiteProbeService.ProbeResult(
                    true, 503, 150L,
                    "OFFLINE", "HTTP_ERROR", null);

                var online = new WebsiteProbeService.ProbeResult(
                    true, 200, 100L,
                    "ONLINE", null, null);

                when(probe.probe(url)).thenReturn(offline);

                check(jdbc, engine, monitor);

                assertEquals(1, failures(jdbc, monitor));
                assertEquals(0L, activeIncidents(jdbc, app));

                System.out.println("PASS | First failure recorded");

                check(jdbc, engine, monitor);

                assertEquals(1L, activeIncidents(jdbc, app));
                assertEquals("HIGH", severity(jdbc, app));

                System.out.println("PASS | HIGH incident created");

                check(jdbc, engine, monitor);

                assertEquals("CRITICAL", severity(jdbc, app));

                System.out.println("PASS | CRITICAL escalation");

                check(jdbc, engine, monitor);

                assertEquals(1L, activeIncidents(jdbc, app));

                System.out.println("PASS | Duplicate prevented");

                when(probe.probe(url)).thenReturn(online);

                check(jdbc, engine, monitor);

                assertEquals(1L, activeIncidents(jdbc, app));

                check(jdbc, engine, monitor);

                assertEquals(0L, activeIncidents(jdbc, app));

                assertEquals(1L, jdbc.queryForObject("""
                    SELECT COUNT(*) FROM incidents
                    WHERE application_id = ?
                    AND status = 'RESOLVED'
                    """, Long.class, app));

                System.out.println("PASS | Automatic recovery");

                assertEquals(6L, jdbc.queryForObject("""
                    SELECT COUNT(*) FROM website_monitor_checks
                    WHERE monitor_id = ?
                    """, Long.class, monitor));

                assertTrue(jdbc.queryForObject("""
                    SELECT COUNT(*) FROM logs
                    WHERE application_id = ?
                    """, Long.class, app) >= 6);

                System.out.println("PASS | History and logs persisted");

                jdbc.update("""
                    UPDATE website_monitors
                    SET monitoring_enabled = FALSE
                    WHERE id = ?
                    """, monitor);

                check(jdbc, engine, monitor);

                verify(probe, times(6)).probe(url);

                System.out.println("PASS | Paused monitoring blocked");

                jdbc.update("""
                    UPDATE website_monitors
                    SET monitoring_enabled = TRUE,
                        next_verification_at =
                            CURRENT_TIMESTAMP - INTERVAL '1 day'
                    WHERE id = ?
                    """, monitor);

                check(jdbc, engine, monitor);

                verify(probe, times(6)).probe(url);

                System.out.println("PASS | Expired verification blocked");

            } finally {
                transaction.setRollbackOnly();
            }
        });

        System.out.println("PASS | Test transaction rolled back");
    }

    private void check(
            JdbcTemplate jdbc,
            WebsiteMonitoringEngine engine,
            Long monitor) {

        jdbc.update("""
            UPDATE website_monitors
            SET next_check_at = NULL
            WHERE id = ?
            """, monitor);

        engine.runCheck(monitor);
    }

    private int failures(JdbcTemplate jdbc, Long monitor) {

        return jdbc.queryForObject("""
            SELECT consecutive_failures
            FROM website_monitors WHERE id = ?
            """, Integer.class, monitor);
    }

    private long activeIncidents(JdbcTemplate jdbc, Long app) {

        return jdbc.queryForObject("""
            SELECT COUNT(*) FROM incidents
            WHERE application_id = ?
            AND status IN ('OPEN', 'INVESTIGATING')
            """, Long.class, app);
    }

    private String severity(JdbcTemplate jdbc, Long app) {

        return jdbc.queryForObject("""
            SELECT severity FROM incidents
            WHERE application_id = ?
            AND status IN ('OPEN', 'INVESTIGATING')
            """, String.class, app);
    }
}