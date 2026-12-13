package com.aegis.aegis_backend.monitoring;

import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.Locale;
import java.sql.Timestamp;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

@Service
public class EmailVerificationService {

    private final JdbcTemplate jdbc;
    private final TransactionTemplate tx;
    private final BrevoEmailService mail;
    private final RequestQuotaService quotas;
    private final String secret;

    private final SecureRandom random = new SecureRandom();

    public EmailVerificationService(
        JdbcTemplate jdbc,
        TransactionTemplate tx,
        BrevoEmailService mail,
        RequestQuotaService quotas,
        @Value("${INCIDENTRA_EMAIL_OTP_SECRET:}") String secret) {

        this.jdbc = jdbc;
        this.tx = tx;
        this.mail = mail;
        this.quotas = quotas;
        this.secret = secret;
    }

    private LocalDateTime now() {
        return LocalDateTime.now(ZoneOffset.UTC);
    }

    private String hash(Long userId, String email, String otp) {

        if (secret.length() < 32) {
            throw new ResponseStatusException(
                HttpStatus.SERVICE_UNAVAILABLE,
                "Email verification is not configured");
        }

        try {
            Mac mac = Mac.getInstance("HmacSHA256");

            mac.init(new SecretKeySpec(
                secret.getBytes(StandardCharsets.UTF_8),
                "HmacSHA256"));

            return HexFormat.of().formatHex(mac.doFinal(
                (userId + ":" + email + ":" + otp)
                    .getBytes(StandardCharsets.UTF_8)));

        } catch (Exception ex) {
            throw new IllegalStateException(
                "Email verification unavailable");
        }
    }

    private Map<String, Object> account(Long userId) {

        return jdbc.queryForMap(
            """
            SELECT email, email_verified
            FROM app_users
            WHERE id = ?
            FOR UPDATE
            """,
            userId
        );
    }

    public Map<String, Object> status(Long userId) {

        Boolean verified = jdbc.queryForObject(
            "SELECT email_verified FROM app_users WHERE id = ?",
            Boolean.class,
            userId);

        return Map.of(
            "emailVerified", Boolean.TRUE.equals(verified),
            "emailServiceConfigured",
                mail.configured() && secret.length() >= 32
        );
    }

    public Map<String, Object> send(Long userId) {

        if (!mail.configured() || secret.length() < 32) {
            throw new ResponseStatusException(
                HttpStatus.SERVICE_UNAVAILABLE,
                "Email verification is not configured");
        }

        String otp = String.format(
            Locale.ROOT, "%06d", random.nextInt(1000000));

        String email = tx.execute(transaction -> {

            Map<String, Object> user = account(userId);

            if (Boolean.TRUE.equals(user.get("email_verified"))) {
                throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    "Email is already verified");
            }

            List<Map<String, Object>> existing =
                jdbc.queryForList(
                    """
                    SELECT created_at
                    FROM email_verifications
                    WHERE user_id = ?
                    """,
                    userId);

            LocalDateTime current = now();

            if (!existing.isEmpty()) {

                LocalDateTime created =
                    ((Timestamp) existing.getFirst()
                        .get("created_at")).toLocalDateTime();

                if (created.plusSeconds(60).isAfter(current)) {
                    throw new ResponseStatusException(
                        HttpStatus.TOO_MANY_REQUESTS,
                        "Wait 60 seconds before requesting another code");
                }
            }

            quotas.daily("OTP_SEND_USER", String.valueOf(userId), 5);
            quotas.daily("OTP_SEND_GLOBAL", "GLOBAL", 200);

            String address = String.valueOf(user.get("email"));

            jdbc.update(
                """
                INSERT INTO email_verifications
                (user_id, email, token_hash, created_at,
                 expires_at, attempts, consumed_at)
                VALUES (?, ?, ?, ?, ?, 0, NULL)
                ON CONFLICT (user_id) DO UPDATE SET
                    email = EXCLUDED.email,
                    token_hash = EXCLUDED.token_hash,
                    created_at = EXCLUDED.created_at,
                    expires_at = EXCLUDED.expires_at,
                    attempts = 0,
                    consumed_at = NULL
                """,
                userId, address, hash(userId, address, otp),
                current, current.plusMinutes(10));

            return address;
        });

        // Network request happens outside the database transaction.
        try {
            mail.sendOtp(email, otp);

        } catch (RuntimeException ex) {

            jdbc.update(
                """
                UPDATE email_verifications
                SET expires_at = ?
                WHERE user_id = ? AND token_hash = ?
                """,
                now(), userId, hash(userId, email, otp));

            throw ex;
        }

        return Map.of(
            "status", "ACCEPTED",
            "expiresInSeconds", 600,
            "resendAfterSeconds", 60
        );
    }

    public Map<String, Object> verify(Long userId, String otp) {

        if (otp == null || !otp.matches("[0-9]{6}")) {
            throw new ResponseStatusException(
                HttpStatus.BAD_REQUEST,
                "Enter a valid six-digit code");
        }

        String result = tx.execute(transaction -> {

            Map<String, Object> user = account(userId);

            if (Boolean.TRUE.equals(user.get("email_verified"))) {
                return "ALREADY_VERIFIED";
            }

            List<Map<String, Object>> rows = jdbc.queryForList(
                """
                SELECT *
                FROM email_verifications
                WHERE user_id = ?
                FOR UPDATE
                """,
                userId);

            if (rows.isEmpty()) {
                return "INVALID";
            }

            Map<String, Object> row = rows.getFirst();

            LocalDateTime expires =
                ((Timestamp) row.get("expires_at"))
                    .toLocalDateTime();

            if (row.get("consumed_at") != null ||
                !expires.isAfter(now())) {
                return "EXPIRED";
            }

            int attempts = ((Number) row.get("attempts")).intValue();

            if (attempts >= 5) {
                return "LOCKED";
            }

            String email = String.valueOf(user.get("email"));

            if (!email.equals(row.get("email"))) {
                return "INVALID";
            }

            byte[] expected = HexFormat.of().parseHex(
                String.valueOf(row.get("token_hash")));

            byte[] submitted = HexFormat.of().parseHex(
                hash(userId, email, otp));

            if (!java.security.MessageDigest.isEqual(
                    expected, submitted)) {

                jdbc.update(
                    """
                    UPDATE email_verifications
                    SET attempts = attempts + 1
                    WHERE user_id = ?
                    """,
                    userId);

                return "INVALID";
            }

            jdbc.update(
                """
                UPDATE email_verifications
                SET consumed_at = ?
                WHERE user_id = ?
                """,
                now(), userId);

            jdbc.update(
                """
                UPDATE app_users
                SET email_verified = TRUE
                WHERE id = ?
                """,
                userId);

            return "VERIFIED";
        });

        // Failed attempts are committed before returning errors.
        if ("LOCKED".equals(result)) {
            throw new ResponseStatusException(
                HttpStatus.TOO_MANY_REQUESTS,
                "Too many attempts. Request a new code.");
        }

        if ("EXPIRED".equals(result)) {
            throw new ResponseStatusException(
                HttpStatus.BAD_REQUEST,
                "Verification code expired");
        }

        if ("INVALID".equals(result)) {
            throw new ResponseStatusException(
                HttpStatus.BAD_REQUEST,
                "Invalid verification code");
        }

        return Map.of(
            "emailVerified", true,
            "status", result
        );
    }
}