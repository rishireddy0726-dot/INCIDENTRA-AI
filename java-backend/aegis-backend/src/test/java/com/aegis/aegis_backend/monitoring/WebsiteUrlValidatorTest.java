package com.aegis.aegis_backend.monitoring;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class WebsiteUrlValidatorTest {

    private final WebsiteUrlValidator validator =
            new WebsiteUrlValidator();

    @Test
    void acceptsPublicDomainSyntax() {
        assertEquals(
            "https://example.com/",
            validator.validate("example.com").url()
        );
    }

    @Test
    void acceptsHttps() {
        assertEquals(
            "example.com",
            validator.validate("https://example.com").hostname()
        );
    }

    @Test
    void acceptsHttp() {
        assertEquals(
            "http://example.com/",
            validator.validate("http://example.com").url()
        );
    }

    @Test
    void acceptsSubdomain() {
        assertEquals(
            "shop.example.com",
            validator.validate("https://shop.example.com").hostname()
        );
    }

    @Test
    void acceptsHealthEndpoint() {
        assertEquals(
            "https://example.com/health",
            validator.validate("https://example.com/health").url()
        );
    }

    @Test
    void normalizesHostname() {
        assertEquals(
            "example.com",
            validator.validate("HTTPS://EXAMPLE.COM").hostname()
        );
    }

    @Test
    void acceptsStandardPort() {
        assertEquals(
            "https://example.com/",
            validator.validate("https://example.com:443").url()
        );
    }

    @Test
    void rejectsUnsafeInputs() {

        String[] inputs = {
            "",
            " ",
            "http://localhost",
            "http://localhost:8080",
            "http://127.0.0.1",
            "http://192.168.1.1",
            "http://10.0.0.1",
            "http://169.254.169.254",
            "http://[::1]",
            "http://[fc00::1]",
            "http://server.internal",
            "http://server.local",
            "http://server.lan",
            "https://example.com:9000",
            "https://example.com:80",
            "ftp://example.com",
            "file:///etc/passwd",
            "https://user:password@example.com",
            "https://example.com?token=secret",
            "https://example.com/#fragment",
            "https://",
            "https://invalid_domain.com",
            "https://-example.com",
            "https://example-.com"
        };

        for (String input : inputs) {
            assertThrows(
                IllegalArgumentException.class,
                () -> validator.validate(input),
                "Unsafe input accepted: " + input
            );
        }
    }

    @Test
    void rejectsNullInput() {
        assertThrows(
            IllegalArgumentException.class,
            () -> validator.validate(null)
        );
    }

    @Test
    void rejectsExcessiveUrlLength() {
        assertThrows(
            IllegalArgumentException.class,
            () -> validator.validate(
                "https://example.com/" + "a".repeat(2100)
            )
        );
    }
}