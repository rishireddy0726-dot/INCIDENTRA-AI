package com.aegis.aegis_backend.monitoring;

import java.net.URI;
import java.util.Locale;

import org.springframework.stereotype.Component;

@Component
public class WebsiteUrlValidator {

    public record ValidatedWebsite(
            String url,
            String hostname
    ) {}

    public ValidatedWebsite validate(String input) {

        if (input == null || input.isBlank()) {
            throw new IllegalArgumentException(
                    "Website URL is required"
            );
        }

        String value = input.trim();

        if (value.length() > 2048) {
            throw new IllegalArgumentException(
                    "Website URL is too long"
            );
        }

        if (!value.contains("://")) {
            value = "https://" + value;
        }

        final URI uri;

        try {
            uri = URI.create(value);
        } catch (IllegalArgumentException ex) {
            throw new IllegalArgumentException(
                    "Invalid website URL"
            );
        }

        String scheme = uri.getScheme();

        if (scheme == null ||
                (!scheme.equalsIgnoreCase("https")
                && !scheme.equalsIgnoreCase("http"))) {

            throw new IllegalArgumentException(
                    "Only HTTP and HTTPS websites are supported"
            );
        }

        if (uri.getRawUserInfo() != null) {
            throw new IllegalArgumentException(
                    "Website credentials are not allowed"
            );
        }

        if (uri.getRawFragment() != null ||
                uri.getRawQuery() != null) {
            throw new IllegalArgumentException(
                    "Use a website URL without query parameters or fragments"
            );
        }

        String hostname = uri.getHost();

        if (hostname == null || hostname.isBlank()) {
            throw new IllegalArgumentException(
                    "A valid public domain name is required"
            );
        }

        hostname = hostname.toLowerCase(Locale.ROOT);

        if (hostname.length() > 253 ||
                !hostname.matches(
                    "(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?"
                )) {

            throw new IllegalArgumentException(
                    "Direct IP addresses and invalid domains are not allowed"
            );
        }

        if (hostname.equals("localhost") ||
                hostname.endsWith(".localhost") ||
                hostname.endsWith(".local") ||
                hostname.endsWith(".internal") ||
                hostname.endsWith(".lan") ||
                hostname.endsWith(".home") ||
                hostname.endsWith(".test") ||
                hostname.endsWith(".invalid") ||
                hostname.endsWith(".onion")) {

            throw new IllegalArgumentException(
                    "Private or reserved domains are not allowed"
            );
        }

        int port = uri.getPort();

        int expectedPort =
                scheme.equalsIgnoreCase("https") ? 443 : 80;

        if (port != -1 && port != expectedPort) {
            throw new IllegalArgumentException(
                    "Custom website ports are not allowed"
            );
        }

        String path = uri.getRawPath();

        if (path == null || path.isEmpty()) {
            path = "/";
        }

        String normalizedUrl =
                scheme.toLowerCase(Locale.ROOT)
                + "://" + hostname + path;

        if (normalizedUrl.length() > 2048) {
            throw new IllegalArgumentException(
                    "Website URL is too long"
            );
        }

        return new ValidatedWebsite(
                normalizedUrl,
                hostname
        );
    }
}
