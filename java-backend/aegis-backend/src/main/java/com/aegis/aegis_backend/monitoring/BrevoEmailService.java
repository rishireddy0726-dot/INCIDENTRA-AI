package com.aegis.aegis_backend.monitoring;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.List;
import java.util.Map;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import tools.jackson.databind.ObjectMapper;

@Service
public class BrevoEmailService {

    private final String apiKey;
    private final String sender;
    private final ObjectMapper mapper = new ObjectMapper();

    private final HttpClient client = HttpClient.newBuilder()
        .connectTimeout(Duration.ofSeconds(5))
        .followRedirects(HttpClient.Redirect.NEVER)
        .build();

    public BrevoEmailService(
        @Value("${INCIDENTRA_BREVO_API_KEY:}") String apiKey,
        @Value("${INCIDENTRA_EMAIL_SENDER:}") String sender) {

        this.apiKey = apiKey;
        this.sender = sender;
    }

    public boolean configured() {
        return !apiKey.isBlank() && !sender.isBlank();
    }

    public void sendOtp(String email, String otp) {

        if (!configured()) {
            throw new ResponseStatusException(
                HttpStatus.SERVICE_UNAVAILABLE,
                "Email verification is not configured");
        }

        String html = """
            <html>
            <body style="font-family:Arial;background:#f1f5f9;padding:24px">
            <div style="background:white;max-width:500px;margin:auto;padding:28px;border-radius:12px">
            <h1 style="color:#0f172a">INCIDENTRA AI</h1>
            <p>Intelligent Application Monitoring</p>
            <hr>
            <h2>Verify your email address</h2>
            <p>Use this verification code:</p>
            <div style="font-size:36px;font-weight:bold;letter-spacing:8px;color:#2563eb">
            %s
            </div>
            <p>This code expires in 10 minutes.</p>
            <p>Never share this code with anyone.</p>
            <p>If you did not request this code, ignore this email.</p>
            <hr>
            <p>INCIDENTRA AI Security</p>
            </div>
            </body>
            </html>
            """.formatted(otp);

        try {
            String body = mapper.writeValueAsString(Map.of(
                "sender", Map.of(
                    "name", "INCIDENTRA AI",
                    "email", sender),
                "to", List.of(Map.of("email", email)),
                "subject", "INCIDENTRA AI - Verify your email",
                "htmlContent", html
            ));

            HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create(
                    "https://api.brevo.com/v3/smtp/email"))
                .timeout(Duration.ofSeconds(20))
                .header("api-key", apiKey)
                .header("Content-Type", "application/json")
                .header("Accept", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(body))
                .build();

            HttpResponse<Void> response = client.send(
                request,
                HttpResponse.BodyHandlers.discarding());

            if (response.statusCode() < 200 ||
                response.statusCode() >= 300) {

                throw new ResponseStatusException(
                    HttpStatus.BAD_GATEWAY,
                    "Email provider rejected the request");
            }

        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();

            throw new ResponseStatusException(
                HttpStatus.SERVICE_UNAVAILABLE,
                "Email delivery interrupted");

        } catch (ResponseStatusException ex) {
            throw ex;

        } catch (Exception ex) {
            throw new ResponseStatusException(
                HttpStatus.BAD_GATEWAY,
                "Email delivery temporarily unavailable");
        }
    }
}