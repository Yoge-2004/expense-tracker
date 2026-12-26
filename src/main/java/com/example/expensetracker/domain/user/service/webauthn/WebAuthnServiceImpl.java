package com.example.expensetracker.domain.user.service.webauthn;

import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.model.WebAuthnChallenge;
import com.example.expensetracker.domain.user.model.WebAuthnCredential;
import com.example.expensetracker.domain.user.repository.WebAuthnChallengeRepository;
import com.example.expensetracker.domain.user.repository.WebAuthnCredentialRepository;
import com.example.expensetracker.domain.user.security.WebAuthnCredentialRepositoryAdapter;
import com.example.expensetracker.infrastructure.security.jwt.JwtService;
import com.yubico.webauthn.AssertionRequest;
import com.yubico.webauthn.AssertionResult;
import com.yubico.webauthn.FinishAssertionOptions;
import com.yubico.webauthn.FinishRegistrationOptions;
import com.yubico.webauthn.RegistrationResult;
import com.yubico.webauthn.RelyingParty;
import com.yubico.webauthn.StartAssertionOptions;
import com.yubico.webauthn.StartRegistrationOptions;
import com.yubico.webauthn.data.AuthenticatorSelectionCriteria;
import com.yubico.webauthn.data.ByteArray;
import com.yubico.webauthn.data.PublicKeyCredential;
import com.yubico.webauthn.data.PublicKeyCredentialCreationOptions;
import com.yubico.webauthn.data.RelyingPartyIdentity;
import com.yubico.webauthn.data.ResidentKeyRequirement;
import com.yubico.webauthn.data.UserIdentity;
import com.yubico.webauthn.data.UserVerificationRequirement;
import com.yubico.webauthn.exception.AssertionFailedException;
import com.yubico.webauthn.exception.RegistrationFailedException;
import java.io.IOException;
import java.net.URI;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/**
 * Default {@link WebAuthnService} implementation managing passkey registration,
 * login assertions, recovery verification, and JWT issuance.
 */
@Slf4j
@Service
@Transactional(readOnly = true)
public class WebAuthnServiceImpl implements WebAuthnService {

    static final int MAX_CREDENTIALS_PER_USER = 20;
    static final int MAX_PAYLOAD_LENGTH = 65_536;
    static final int MAX_TRANSACTION_ID_LENGTH = 64;
    static final int MAX_LABEL_LENGTH = 120;

    private static final String DEFAULT_RP_ID = "cozy-narwhal-3099ad.netlify.app";
    private static final String DEFAULT_ORIGIN = "https://cozy-narwhal-3099ad.netlify.app";
    private static final String REGISTRATION = "registration";
    private static final String ASSERTION = "assertion";
    private static final int CHALLENGE_TTL_MINUTES = 5;

    private final WebAuthnChallengeRepository challenges;
    private final WebAuthnCredentialRepository credentials;
    private final JwtService jwtService;
    private final WebAuthnCredentialRepositoryAdapter credentialRepository;
    private final RelyingParty relyingParty;
    private final Clock clock;
    private final SecureRandom secureRandom = new SecureRandom();

    @Autowired
    public WebAuthnServiceImpl(
            WebAuthnChallengeRepository challenges,
            WebAuthnCredentialRepository credentials,
            JwtService jwtService,
            WebAuthnCredentialRepositoryAdapter credentialRepository,
            @Value("${app.webauthn.rp-id:cozy-narwhal-3099ad.netlify.app}") String rpId,
            @Value("${app.webauthn.origin:https://cozy-narwhal-3099ad.netlify.app}") String origin,
            ObjectProvider<Clock> clockProvider) {
        this(
                challenges,
                credentials,
                jwtService,
                credentialRepository,
                rpId,
                origin,
                clockProvider != null ? clockProvider.getIfAvailable(Clock::systemUTC) : Clock.systemUTC());
    }

    public WebAuthnServiceImpl(
            WebAuthnChallengeRepository challenges,
            WebAuthnCredentialRepository credentials,
            JwtService jwtService,
            WebAuthnCredentialRepositoryAdapter credentialRepository,
            String rpId,
            String origin) {
        this(challenges, credentials, jwtService, credentialRepository, rpId, origin, Clock.systemUTC());
    }

    WebAuthnServiceImpl(
            WebAuthnChallengeRepository challenges,
            WebAuthnCredentialRepository credentials,
            JwtService jwtService,
            WebAuthnCredentialRepositoryAdapter credentialRepository,
            String rpId,
            String origin,
            Clock clock) {
        this.challenges = challenges;
        this.credentials = credentials;
        this.jwtService = jwtService;
        this.credentialRepository = credentialRepository;
        this.clock = clock != null ? clock : Clock.systemUTC();

        String resolvedRpId = (rpId != null && !rpId.isBlank()) ? rpId.trim() : DEFAULT_RP_ID;
        Set<String> allowedOrigins = parseAllowedOrigins(origin);
        this.relyingParty = RelyingParty.builder()
                .identity(RelyingPartyIdentity.builder().id(resolvedRpId).name("Expense Tracker Pro").build())
                .credentialRepository(credentialRepository)
                .origins(allowedOrigins)
                .allowUntrustedAttestation(true)
                .validateSignatureCounter(true)
                .build();
    }

    @Override
    @Transactional
    public Map<String, String> startRegistration(User user) {
        if (user == null || user.getId() == null) {
            throw new IllegalArgumentException("User and User ID cannot be null");
        }
        cleanupExpiredChallenges();

        List<WebAuthnCredential> existingCredentials = credentials.findByUserId(user.getId());
        if (existingCredentials.size() >= MAX_CREDENTIALS_PER_USER) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Maximum number of passkeys reached.");
        }

        byte[] userHandle = existingCredentials.stream()
                .findFirst()
                .map(c -> {
                    try {
                        return ByteArray.fromBase64Url(c.getUserHandle()).getBytes();
                    } catch (com.yubico.webauthn.data.exception.Base64UrlException e) {
                        return null;
                    }
                })
                .orElseGet(() -> {
                    byte[] handle = new byte[32];
                    secureRandom.nextBytes(handle);
                    return handle;
                });

        UserIdentity identity = UserIdentity.builder()
                .name(user.getEmail())
                .displayName(user.getName())
                .id(new ByteArray(userHandle))
                .build();

        PublicKeyCredentialCreationOptions request = relyingParty.startRegistration(
                StartRegistrationOptions.builder()
                        .user(identity)
                        .authenticatorSelection(
                                AuthenticatorSelectionCriteria.builder()
                                        .residentKey(ResidentKeyRequirement.PREFERRED)
                                        .userVerification(UserVerificationRequirement.REQUIRED)
                                        .build()
                        )
                        .build()
        );

        String transactionId = UUID.randomUUID().toString();
        try {
            saveChallenge(transactionId, user.getId(), REGISTRATION, request.toJson());
            log.info("WebAuthn registration challenge created for userId={}, transactionId={}",
                    user.getId(), transactionId);
            return Map.of("transactionId", transactionId, "publicKey", request.toCredentialsCreateJson());
        } catch (IOException ex) {
            log.error("Failed to serialize registration options for userId={}: {}",
                    user.getId(), ex.getMessage(), ex);
            throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR,
                    "Unable to prepare biometric registration.", ex);
        }
    }

    @Override
    @Transactional(noRollbackFor = ResponseStatusException.class)
    public void finishRegistration(User user, String transactionId, String credentialJson) {
        finishRegistration(user, transactionId, credentialJson, null);
    }

    @Override
    @Transactional(noRollbackFor = ResponseStatusException.class)
    public void finishRegistration(User user, String transactionId, String credentialJson, String label) {
        if (user == null || user.getId() == null) {
            throw new IllegalArgumentException("User and User ID cannot be null");
        }
        validateCeremonyInputs(transactionId, credentialJson, "Credential JSON");

        WebAuthnChallenge challenge = consumeChallenge(transactionId.trim(), REGISTRATION, user.getId());
        try {
            PublicKeyCredentialCreationOptions request =
                    PublicKeyCredentialCreationOptions.fromJson(challenge.getRequestJson());
            PublicKeyCredential<com.yubico.webauthn.data.AuthenticatorAttestationResponse,
                    com.yubico.webauthn.data.ClientRegistrationExtensionOutputs> credential =
                    PublicKeyCredential.parseRegistrationResponseJson(credentialJson);

            RegistrationResult result = relyingParty.finishRegistration(
                    FinishRegistrationOptions.builder().request(request).response(credential).build()
            );

            if (!result.isUserVerified()) {
                log.warn("WebAuthn registration failed: user not verified for userId={}, transactionId={}",
                        user.getId(), sanitizeForLog(transactionId));
                throw new ResponseStatusException(HttpStatus.UNAUTHORIZED,
                        "Biometric verification was not completed.");
            }

            List<WebAuthnCredential> existing = credentials.findByUserId(user.getId());
            if (existing.size() >= MAX_CREDENTIALS_PER_USER) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                        "Maximum number of passkeys reached.");
            }
            String resolvedLabel = sanitizeLabel(label, existing.size() + 1);

            WebAuthnCredential stored = new WebAuthnCredential();
            stored.setUser(user);
            stored.setCredentialId(result.getKeyId().getId().getBase64Url());
            stored.setPublicKeyCose(result.getPublicKeyCose().getBase64Url());
            stored.setUserHandle(request.getUser().getId().getBase64Url());
            stored.setSignatureCount(result.getSignatureCount());
            stored.setLabel(resolvedLabel);
            stored.setCreatedAt(LocalDateTime.now(clock));
            credentials.save(stored);
            log.info("WebAuthn credential registered successfully for userId={}, credentialId={}",
                    user.getId(), stored.getCredentialId());
        } catch (RegistrationFailedException | IllegalArgumentException ex) {
            log.warn("WebAuthn registration attestation failed for userId={}, transactionId={}: {}",
                    user.getId(), sanitizeForLog(transactionId), ex.getMessage());
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Biometric registration could not be completed.", ex);
        } catch (IOException ex) {
            log.error("WebAuthn registration payload deserialization error for userId={}: {}",
                    user.getId(), ex.getMessage(), ex);
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Biometric registration could not be completed.", ex);
        }
    }

    @Override
    @Transactional
    public Map<String, String> startAuthentication() {
        return startAuthentication(null);
    }

    @Override
    @Transactional
    public Map<String, String> startAuthentication(String identifier) {
        cleanupExpiredChallenges();
        StartAssertionOptions.StartAssertionOptionsBuilder options = StartAssertionOptions.builder()
                .userVerification(UserVerificationRequirement.REQUIRED);
        if (identifier != null && !identifier.isBlank()) {
            String cleanIdentifier = identifier.trim();
            if (cleanIdentifier.length() <= 255
                    && !credentialRepository.getCredentialIdsForUsername(cleanIdentifier).isEmpty()) {
                options.username(cleanIdentifier);
            }
        }
        AssertionRequest request = relyingParty.startAssertion(options.build());

        String transactionId = UUID.randomUUID().toString();
        try {
            saveChallenge(transactionId, null, ASSERTION, request.toJson());
            log.info("WebAuthn login assertion challenge created: transactionId={}", transactionId);
            return Map.of("transactionId", transactionId, "publicKey", request.toCredentialsGetJson());
        } catch (IOException ex) {
            log.error("Failed to serialize assertion request for transactionId={}: {}",
                    transactionId, ex.getMessage(), ex);
            throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR,
                    "Unable to prepare biometric login.", ex);
        }
    }

    @Override
    @Transactional(noRollbackFor = ResponseStatusException.class)
    public Map<String, Object> finishAuthentication(String transactionId, String assertionJson) {
        User user = verifyAssertion(transactionId, assertionJson);
        Map<String, Object> response = new HashMap<>();
        response.put("token", jwtService.generateToken(user.getId(), user.getEmail()));
        response.put("userId", user.getId());
        response.put("name", user.getName() != null ? user.getName() : "");
        response.put("username", user.getUsername() != null ? user.getUsername() : "");
        response.put("email", user.getEmail() != null ? user.getEmail() : "");
        response.put("currency", user.getCurrency() != null ? user.getCurrency() : "INR");
        response.put("hasSecurityPin", user.hasSecurityPin());
        return response;
    }

    @Override
    @Transactional(noRollbackFor = ResponseStatusException.class)
    public User verifyAssertionForRecovery(String transactionId, String assertionJson) {
        return verifyAssertion(transactionId, assertionJson);
    }

    private User verifyAssertion(String transactionId, String assertionJson) {
        validateCeremonyInputs(transactionId, assertionJson, "Assertion JSON");

        WebAuthnChallenge challenge = consumeChallenge(transactionId.trim(), ASSERTION, null);
        try {
            AssertionRequest request = AssertionRequest.fromJson(challenge.getRequestJson());
            PublicKeyCredential<com.yubico.webauthn.data.AuthenticatorAssertionResponse,
                    com.yubico.webauthn.data.ClientAssertionExtensionOutputs> credential =
                    PublicKeyCredential.parseAssertionResponseJson(assertionJson);

            AssertionResult result = relyingParty.finishAssertion(
                    FinishAssertionOptions.builder().request(request).response(credential).build()
            );

            if (!result.isSuccess() || !result.isUserVerified()) {
                log.warn("WebAuthn assertion verification failed or unverified for transactionId={}",
                        sanitizeForLog(transactionId));
                throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Biometric verification failed.");
            }

            WebAuthnCredential stored = credentials.findByCredentialId(
                            result.getCredential().getCredentialId().getBase64Url())
                    .orElseThrow(() -> {
                        log.warn("WebAuthn assertion credential not recognized for transactionId={}",
                                sanitizeForLog(transactionId));
                        return new ResponseStatusException(HttpStatus.UNAUTHORIZED,
                                "Biometric credential is not registered.");
                    });

            User user = stored.getUser();
            if (user == null || !user.isEnabled() || user.isAccountLocked()) {
                log.warn("WebAuthn login rejected: user account userId={} is locked or disabled",
                        user != null ? user.getId() : null);
                throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Account is unavailable.");
            }

            stored.setSignatureCount(result.getSignatureCount());
            stored.setLastUsedAt(LocalDateTime.now(clock));
            credentials.save(stored);

            log.info("WebAuthn assertion verified successfully for userId={}, credentialId={}",
                    user.getId(), stored.getCredentialId());

            return user;
        } catch (AssertionFailedException | IllegalArgumentException ex) {
            log.warn("WebAuthn assertion failed for transactionId={}: {}",
                    sanitizeForLog(transactionId), ex.getMessage());
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Biometric verification failed.", ex);
        } catch (IOException ex) {
            log.error("WebAuthn assertion JSON parsing error for transactionId={}: {}",
                    sanitizeForLog(transactionId), ex.getMessage(), ex);
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Biometric verification failed.", ex);
        }
    }

    @Override
    @Transactional
    public void disableForUser(User user) {
        if (user == null || user.getId() == null) {
            throw new IllegalArgumentException("User and User ID cannot be null");
        }
        log.info("Disabling all WebAuthn credentials for userId={}", user.getId());
        credentials.deleteAll(credentials.findByUserId(user.getId()));
    }

    @Override
    public boolean isWebAuthnEnabled(User user) {
        if (user == null || user.getId() == null) {
            return false;
        }
        return credentials.existsByUserId(user.getId());
    }

    @Override
    public List<Map<String, Object>> listCredentials(User user) {
        if (user == null || user.getId() == null) {
            return List.of();
        }
        List<WebAuthnCredential> list = credentials.findByUserId(user.getId());
        List<Map<String, Object>> out = new ArrayList<>(list.size());
        for (int i = 0; i < list.size(); i++) {
            WebAuthnCredential cred = list.get(i);
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("id", cred.getId());
            String label = cred.getLabel();
            item.put("label", (label != null && !label.isBlank()) ? label : "Passkey #" + (i + 1));
            item.put("createdAt", cred.getCreatedAt());
            item.put("lastUsedAt", cred.getLastUsedAt());
            out.add(item);
        }
        return out;
    }

    @Override
    @Transactional
    public void deleteCredential(User user, Long credentialId) {
        if (user == null || user.getId() == null || credentialId == null) {
            throw new IllegalArgumentException("User and credential ID cannot be null");
        }
        WebAuthnCredential stored = credentials.findByIdAndUserId(credentialId, user.getId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Passkey not found."));
        credentials.delete(stored);
        log.info("Removed WebAuthn credential id={} for userId={}", credentialId, user.getId());
    }

    private void saveChallenge(String id, Long userId, String ceremony, String requestJson) {
        WebAuthnChallenge challenge = new WebAuthnChallenge();
        challenge.setId(id);
        challenge.setUserId(userId);
        challenge.setCeremony(ceremony);
        challenge.setRequestJson(requestJson);
        challenge.setExpiresAt(LocalDateTime.now(clock).plusMinutes(CHALLENGE_TTL_MINUTES));
        challenges.save(challenge);
    }

    private WebAuthnChallenge consumeChallenge(String id, String ceremony, Long userId) {
        if (id == null || id.isBlank()) {
            log.warn("WebAuthn challenge consumption rejected: transactionId is null or blank");
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid biometric transaction.");
        }
        WebAuthnChallenge challenge = challenges.findByIdAndCeremony(id, ceremony)
                .orElseThrow(() -> {
                    log.warn("WebAuthn challenge not found for transactionId={}, ceremony={}",
                            sanitizeForLog(id), ceremony);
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
                    sanitizeForLog(id), challenge.getExpiresAt());
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Biometric transaction has expired.");
        }
        return challenge;
    }

    private void cleanupExpiredChallenges() {
        try {
            challenges.deleteByExpiresAtBefore(LocalDateTime.now(clock));
        } catch (Exception ex) {
            log.debug("Challenge cleanup encountered non-critical error: {}", ex.getMessage());
        }
    }

    private static void validateCeremonyInputs(String transactionId, String payloadJson, String payloadName) {
        if (transactionId == null || transactionId.isBlank()) {
            throw new IllegalArgumentException("Transaction ID cannot be null or blank");
        }
        if (transactionId.trim().length() > MAX_TRANSACTION_ID_LENGTH) {
            throw new IllegalArgumentException("Transaction ID exceeds maximum length");
        }
        if (payloadJson == null || payloadJson.isBlank()) {
            throw new IllegalArgumentException(payloadName + " cannot be null or blank");
        }
        if (payloadJson.length() > MAX_PAYLOAD_LENGTH) {
            throw new IllegalArgumentException(payloadName + " exceeds maximum allowed size");
        }
    }

    /** Executes {@code sanitizeLabel} (sanitize label). */
    public static String sanitizeLabel(String label, int nextIndex) {
        if (label == null) {
            return "Passkey #" + nextIndex;
        }
        StringBuilder cleaned = new StringBuilder(Math.min(label.length(), MAX_LABEL_LENGTH));
        for (int i = 0; i < label.length() && cleaned.length() < MAX_LABEL_LENGTH; i++) {
            char ch = label.charAt(i);
            if (ch >= 0x20 && ch != 0x7F) {
                cleaned.append(ch);
            }
        }
        String result = cleaned.toString().trim();
        return result.isEmpty() ? "Passkey #" + nextIndex : result;
    }

    private static Set<String> parseAllowedOrigins(String originConfig) {
        Set<String> allowed = Arrays.stream((originConfig == null ? "" : originConfig).split(","))
                .map(String::trim)
                .map(WebAuthnServiceImpl::normalizeOrigin)
                .filter(s -> s != null && !s.isBlank())
                .collect(Collectors.toUnmodifiableSet());
        return allowed.isEmpty() ? Set.of(DEFAULT_ORIGIN) : allowed;
    }

    private static String normalizeOrigin(String candidate) {
        if (candidate == null || candidate.isBlank() || candidate.contains("*")
                || "null".equalsIgnoreCase(candidate)) {
            return null;
        }
        String stripped = candidate.endsWith("/") ? candidate.substring(0, candidate.length() - 1) : candidate;
        try {
            URI uri = URI.create(stripped);
            String scheme = uri.getScheme();
            String host = uri.getHost();
            if (scheme == null || host == null || host.isBlank() || uri.getUserInfo() != null
                    || (uri.getRawPath() != null && !uri.getRawPath().isEmpty())
                    || uri.getRawQuery() != null || uri.getRawFragment() != null) {
                return null;
            }
            String lowerScheme = scheme.toLowerCase(Locale.ROOT);
            if (!"https".equals(lowerScheme) && !"http".equals(lowerScheme)) {
                return null;
            }
            int port = uri.getPort();
            String lowerHost = host.toLowerCase(Locale.ROOT);
            return port > 0 ? lowerScheme + "://" + lowerHost + ":" + port : lowerScheme + "://" + lowerHost;
        } catch (IllegalArgumentException ex) {
            return null;
        }
    }

    private static String sanitizeForLog(String value) {
        if (value == null) {
            return "null";
        }
        StringBuilder sb = new StringBuilder(Math.min(value.length(), MAX_TRANSACTION_ID_LENGTH));
        for (int i = 0; i < value.length() && sb.length() < MAX_TRANSACTION_ID_LENGTH; i++) {
            char ch = value.charAt(i);
            sb.append(ch >= 0x20 && ch != 0x7F ? ch : '?');
        }
        return sb.toString();
    }
}
