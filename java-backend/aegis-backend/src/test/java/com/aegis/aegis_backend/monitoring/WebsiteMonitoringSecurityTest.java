package com.aegis.aegis_backend.monitoring;

import java.net.InetAddress;
import java.time.LocalDateTime;

import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.server.ResponseStatusException;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;

class WebsiteMonitoringSecurityTest {

    @Test
    void rejectsAdditionalUnsafeNetworkAddresses() throws Exception {

        PublicAddressValidator validator =
            new PublicAddressValidator();

        String[] blocked = {
            "127.255.255.255",
            "10.255.255.255",
            "169.254.1.1",
            "192.168.255.255",
            "198.19.255.255",
            "100.100.100.200",
            "0.1.2.3",
            "2001:db8::1",
            "ff02::1"
        };

        for (String address : blocked) {
            assertFalse(
                validator.isPublic(
                    InetAddress.getByName(address)
                ),
                address
            );
        }

        assertFalse(validator.isPublic(null));
    }

    @Test
    void permitsValidPublicIPv4Addresses() throws Exception {

        PublicAddressValidator validator =
            new PublicAddressValidator();

        for (String address : new String[]{
            "8.8.4.4",
            "9.9.9.9",
            "1.0.0.1"
        }) {
            assertTrue(
                validator.isPublic(
                    InetAddress.getByName(address)
                )
            );
        }
    }

    @Test
    void acceptsRequestWithinDailyQuota() {

        JdbcTemplate jdbc = mock(JdbcTemplate.class);

        when(jdbc.update(
            anyString(),
            eq("WEBSITE_AI"),
            eq("123"),
            any(LocalDateTime.class),
            eq(30)
        )).thenReturn(1);

        RequestQuotaService service =
            new RequestQuotaService(jdbc);

        assertDoesNotThrow(
            () -> service.daily("WEBSITE_AI", "123", 30)
        );
    }

    @Test
    void rejectsRequestAfterDailyQuota() {

        JdbcTemplate jdbc = mock(JdbcTemplate.class);

        when(jdbc.update(
            anyString(),
            eq("WEBSITE_AI"),
            eq("123"),
            any(LocalDateTime.class),
            eq(30)
        )).thenReturn(0);

        RequestQuotaService service =
            new RequestQuotaService(jdbc);

        ResponseStatusException exception =
            assertThrows(
                ResponseStatusException.class,
                () -> service.daily(
                    "WEBSITE_AI", "123", 30
                )
            );

        assertEquals(
            429,
            exception.getStatusCode().value()
        );
    }

    @Test
    void verificationExpiryRequestsMonitoringSuspension() {

        JdbcTemplate jdbc = mock(JdbcTemplate.class);

        WebsiteMonitoringMaintenance maintenance =
            new WebsiteMonitoringMaintenance(jdbc);

        maintenance.expireVerification();

        verify(jdbc).update(org.mockito.ArgumentMatchers.<String>argThat(sql ->
            sql.contains("REVERIFICATION_REQUIRED") &&
            sql.contains("monitoring_enabled = FALSE") &&
            sql.contains("next_check_at = NULL") &&
            sql.contains("next_verification_at") &&
            sql.contains("SET active = FALSE")
        ));
    }

    @Test
    void maintenanceRequestsRetentionCleanup() {

        JdbcTemplate jdbc = mock(JdbcTemplate.class);

        WebsiteMonitoringMaintenance maintenance =
            new WebsiteMonitoringMaintenance(jdbc);

        maintenance.cleanup();

        verify(jdbc).update(org.mockito.ArgumentMatchers.<String>argThat(sql ->
            sql.contains("DELETE FROM website_monitor_checks") &&
            sql.contains("90 days")
        ));

        verify(jdbc).update(org.mockito.ArgumentMatchers.<String>argThat(sql ->
            sql.contains("DELETE FROM incidentra_request_quotas") &&
            sql.contains("7 days")
        ));
    }
}