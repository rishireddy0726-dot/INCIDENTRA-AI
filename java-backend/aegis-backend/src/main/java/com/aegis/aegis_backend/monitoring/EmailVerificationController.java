package com.aegis.aegis_backend.monitoring;

import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import com.aegis.aegis_backend.respository.AppUserRepository;

@RestController
@RequestMapping("/api/applications/email-verification")
public class EmailVerificationController {

    private final EmailVerificationService verification;
    private final AppUserRepository users;

    public EmailVerificationController(
        EmailVerificationService verification,
        AppUserRepository users) {

        this.verification = verification;
        this.users = users;
    }

    private Long userId(Jwt jwt) {

        if (jwt == null) {
            throw new ResponseStatusException(
                HttpStatus.UNAUTHORIZED,
                "Authentication required");
        }

        return users.findByUsernameIgnoreCase(jwt.getSubject())
            .orElseThrow(() -> new ResponseStatusException(
                HttpStatus.UNAUTHORIZED,
                "Account not found"))
            .getId();
    }

    @GetMapping("/status")
    public Map<String, Object> status(
        @AuthenticationPrincipal Jwt jwt) {

        return verification.status(userId(jwt));
    }

    @PostMapping("/send")
    public Map<String, Object> send(
        @AuthenticationPrincipal Jwt jwt) {

        return verification.send(userId(jwt));
    }

    public record VerifyRequest(String otp) {}

    @PostMapping("/verify")
    public Map<String, Object> verify(
        @AuthenticationPrincipal Jwt jwt,
        @RequestBody VerifyRequest request) {

        return verification.verify(
            userId(jwt),
            request == null ? null : request.otp());
    }
}