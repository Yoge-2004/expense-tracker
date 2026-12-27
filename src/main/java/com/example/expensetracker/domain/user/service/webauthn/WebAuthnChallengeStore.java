package com.example.expensetracker.domain.user.service.webauthn;

import com.example.expensetracker.domain.user.model.WebAuthnChallenge;
import com.example.expensetracker.domain.user.repository.WebAuthnChallengeRepository;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import java.time.Clock;
import java.time.LocalDateTime;

/**
 * Single-use WebAuthn challenge store enforcing TTL expiry, ceremony binding,
 * account ownership verification, and replay protection via immediate deletion.
 */
@Slf4j
final class WebAuthnChallengeStore {

    private static final int CHALLENGE_TTL_MINUTES = 5;

    private final WebAuthnChallengeRepository challenges;
    private final Clock clock;

    WebAuthnChallengeStore(WebAuthnChallengeRepository challenges, Clock clock) {
        this.challenges = challenges;
        this.clock = clock;
    }

    void saveChallenge(String id, Long userId, String ceremony, String requestJson) {
        WebAuthnChallenge challenge = new WebAuthnChallenge();
        challenge.setId(id);
        challenge.setUserId(userId);
        challenge.setCeremony(ceremony);
        challenge.setRequestJson(requestJson);
        challenge.setExpiresAt(LocalDateTime.now(clock).plusMinutes(CHALLENGE_TTL_MINUTES));
        challenges.save(challenge);
    }

    WebAuthnChallenge consumeChallenge(String id, String ceremony, Long userId) {
        if (id == null || id.isBlank()) {
            log.warn("WebAuthn challenge consumption rejected: transactionId is null or blank");
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid biometric transaction.");
        }
        WebAuthnChallenge challenge = challenges.findByIdAndCeremony(id, ceremony)
                .orElseThrow(() -> {
                    log.warn("WebAuthn challenge not found for transactionId={}, ceremony={}",
                            WebAuthnCeremonySupport.sanitizeForLog(id), ceremony);
                    return new ResponseStatusException(HttpStatus.UNAUTHORIZED,
                            "Biometric transaction has expired or is invalid.");
                });
        if (userId != null && !userId.equals(challenge.getUserId())) {
            log.warn("WebAuthn challenge ownership mismatch: expected userId={}, got challenge userId={}",
                    userId, challenge.getUserId());
            throw new ResponseStatusException(HttpStatus.FORBIDDEN,
                    "Biometric transaction does not belong to this account.");
        }
        challenges.deleteById(id);
        if (challenge.getExpiresAt().isBefore(LocalDateTime.now(clock))) {
            log.warn("WebAuthn challenge expired for transactionId={}, expiredAt={}",
                    WebAuthnCeremonySupport.sanitizeForLog(id), challenge.getExpiresAt());
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Biometric transaction has expired.");
        }
        return challenge;
    }

    void cleanupExpiredChallenges() {
        try {
            challenges.deleteByExpiresAtBefore(LocalDateTime.now(clock));
        } catch (Exception ex) {
            log.debug("Challenge cleanup encountered non-critical error: {}", ex.getMessage());
        }
    }
}
