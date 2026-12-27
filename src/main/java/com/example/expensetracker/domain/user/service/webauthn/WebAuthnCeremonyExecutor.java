package com.example.expensetracker.domain.user.service.webauthn;

import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.model.WebAuthnChallenge;
import com.example.expensetracker.domain.user.model.WebAuthnCredential;
import com.example.expensetracker.domain.user.repository.WebAuthnCredentialRepository;
import com.example.expensetracker.domain.user.security.WebAuthnCredentialRepositoryAdapter;
import com.yubico.webauthn.AssertionRequest;
import com.yubico.webauthn.AssertionResult;
import com.yubico.webauthn.FinishAssertionOptions;
import com.yubico.webauthn.FinishRegistrationOptions;
import com.yubico.webauthn.RegistrationResult;
import com.yubico.webauthn.RelyingParty;
import com.yubico.webauthn.StartAssertionOptions;
import com.yubico.webauthn.StartRegistrationOptions;
import com.yubico.webauthn.data.AuthenticatorAssertionResponse;
import com.yubico.webauthn.data.AuthenticatorAttestationResponse;
import com.yubico.webauthn.data.AuthenticatorSelectionCriteria;
import com.yubico.webauthn.data.ByteArray;
import com.yubico.webauthn.data.ClientAssertionExtensionOutputs;
import com.yubico.webauthn.data.ClientRegistrationExtensionOutputs;
import com.yubico.webauthn.data.PublicKeyCredential;
import com.yubico.webauthn.data.PublicKeyCredentialCreationOptions;
import com.yubico.webauthn.data.ResidentKeyRequirement;
import com.yubico.webauthn.data.UserIdentity;
import com.yubico.webauthn.data.UserVerificationRequirement;
import com.yubico.webauthn.exception.AssertionFailedException;
import com.yubico.webauthn.exception.RegistrationFailedException;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Executes WebAuthn registration and assertion cryptographic ceremonies
 * for {@link WebAuthnServiceImpl}.
 */
@Slf4j
final class WebAuthnCeremonyExecutor {

    private static final String REGISTRATION = "registration";
    private static final String ASSERTION = "assertion";

    private final WebAuthnCredentialRepository credentials;
    private final WebAuthnCredentialRepositoryAdapter credentialRepository;
    private final RelyingParty relyingParty;
    private final WebAuthnChallengeStore challengeStore;
    private final Clock clock;
    private final SecureRandom secureRandom = new SecureRandom();

    WebAuthnCeremonyExecutor(
            WebAuthnCredentialRepository credentials,
            WebAuthnCredentialRepositoryAdapter credentialRepository,
            RelyingParty relyingParty,
            WebAuthnChallengeStore challengeStore,
            Clock clock) {
        this.credentials = credentials;
        this.credentialRepository = credentialRepository;
        this.relyingParty = relyingParty;
        this.challengeStore = challengeStore;
        this.clock = clock;
    }

    Map<String, String> startRegistration(User user) {
        if (user == null || user.getId() == null) {
            throw new IllegalArgumentException("User and User ID cannot be null");
        }
        challengeStore.cleanupExpiredChallenges();

        List<WebAuthnCredential> existingCredentials = credentials.findByUserId(user.getId());
        if (existingCredentials.size() >= WebAuthnCeremonySupport.MAX_CREDENTIALS_PER_USER) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Maximum number of passkeys reached.");
        }

        byte[] userHandle = WebAuthnCeremonySupport.resolveUserHandle(existingCredentials, secureRandom);
        UserIdentity identity = UserIdentity.builder()
                .name(user.getEmail()).displayName(user.getName()).id(new ByteArray(userHandle)).build();
        PublicKeyCredentialCreationOptions request = relyingParty.startRegistration(
                StartRegistrationOptions.builder()
                        .user(identity)
                        .authenticatorSelection(AuthenticatorSelectionCriteria.builder()
                                .residentKey(ResidentKeyRequirement.PREFERRED)
                                .userVerification(UserVerificationRequirement.REQUIRED)
                                .build())
                        .build());

        String transactionId = UUID.randomUUID().toString();
        try {
            challengeStore.saveChallenge(transactionId, user.getId(), REGISTRATION, request.toJson());
            log.info("WebAuthn registration challenge created for userId={}, transactionId={}", user.getId(), transactionId);
            return Map.of("transactionId", transactionId, "publicKey", request.toCredentialsCreateJson());
        } catch (IOException ex) {
            log.error("Failed to serialize registration options for userId={}: {}", user.getId(), ex.getMessage(), ex);
            throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "Unable to prepare biometric registration.", ex);
        }
    }

    void finishRegistration(User user, String transactionId, String credentialJson, String label) {
        if (user == null || user.getId() == null) {
            throw new IllegalArgumentException("User and User ID cannot be null");
        }
        WebAuthnCeremonySupport.validateCeremonyInputs(transactionId, credentialJson, "Credential JSON");

        WebAuthnChallenge challenge = challengeStore.consumeChallenge(transactionId.trim(), REGISTRATION, user.getId());
        try {
            PublicKeyCredentialCreationOptions request = PublicKeyCredentialCreationOptions.fromJson(challenge.getRequestJson());
            PublicKeyCredential<AuthenticatorAttestationResponse, ClientRegistrationExtensionOutputs> credential =
                    PublicKeyCredential.parseRegistrationResponseJson(credentialJson);
            RegistrationResult result = relyingParty.finishRegistration(
                    FinishRegistrationOptions.builder().request(request).response(credential).build());

            if (!result.isUserVerified()) {
                log.warn("WebAuthn registration failed: user not verified for userId={}, transactionId={}",
                        user.getId(), WebAuthnCeremonySupport.sanitizeForLog(transactionId));
                throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Biometric verification was not completed.");
            }
            List<WebAuthnCredential> existing = credentials.findByUserId(user.getId());
            if (existing.size() >= WebAuthnCeremonySupport.MAX_CREDENTIALS_PER_USER) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Maximum number of passkeys reached.");
            }

            WebAuthnCredential stored = new WebAuthnCredential();
            stored.setUser(user);
            stored.setCredentialId(result.getKeyId().getId().getBase64Url());
            stored.setPublicKeyCose(result.getPublicKeyCose().getBase64Url());
            stored.setUserHandle(request.getUser().getId().getBase64Url());
            stored.setSignatureCount(result.getSignatureCount());
            stored.setLabel(WebAuthnCeremonySupport.sanitizeLabel(label, existing.size() + 1));
            stored.setCreatedAt(LocalDateTime.now(clock));
            credentials.save(stored);
            log.info("WebAuthn credential registered successfully for userId={}, credentialId={}",
                    user.getId(), stored.getCredentialId());
        } catch (RegistrationFailedException | IllegalArgumentException | IOException ex) {
            log.warn("WebAuthn registration failed for userId={}, transactionId={}: {}",
                    user.getId(), WebAuthnCeremonySupport.sanitizeForLog(transactionId), ex.getMessage());
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Biometric registration could not be completed.", ex);
        }
    }

    Map<String, String> startAuthentication(String identifier) {
        challengeStore.cleanupExpiredChallenges();
        StartAssertionOptions.StartAssertionOptionsBuilder options = StartAssertionOptions.builder()
                .userVerification(UserVerificationRequirement.REQUIRED);
        if (identifier != null && !identifier.isBlank()) {
            String cleanIdentifier = identifier.trim();
            if (cleanIdentifier.length() <= 255 && !credentialRepository.getCredentialIdsForUsername(cleanIdentifier).isEmpty()) {
                options.username(cleanIdentifier);
            }
        }
        AssertionRequest request = relyingParty.startAssertion(options.build());
        String transactionId = UUID.randomUUID().toString();
        try {
            challengeStore.saveChallenge(transactionId, null, ASSERTION, request.toJson());
            log.info("WebAuthn login assertion challenge created: transactionId={}", transactionId);
            return Map.of("transactionId", transactionId, "publicKey", request.toCredentialsGetJson());
        } catch (IOException ex) {
            log.error("Failed to serialize assertion request for transactionId={}: {}", transactionId, ex.getMessage(), ex);
            throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "Unable to prepare biometric login.", ex);
        }
    }

    User verifyAssertion(String transactionId, String assertionJson) {
        WebAuthnCeremonySupport.validateCeremonyInputs(transactionId, assertionJson, "Assertion JSON");
        WebAuthnChallenge challenge = challengeStore.consumeChallenge(transactionId.trim(), ASSERTION, null);
        try {
            AssertionRequest request = AssertionRequest.fromJson(challenge.getRequestJson());
            PublicKeyCredential<AuthenticatorAssertionResponse, ClientAssertionExtensionOutputs> credential =
                    PublicKeyCredential.parseAssertionResponseJson(assertionJson);
            AssertionResult result = relyingParty.finishAssertion(
                    FinishAssertionOptions.builder().request(request).response(credential).build());

            if (!result.isSuccess() || !result.isUserVerified()) {
                log.warn("WebAuthn assertion verification failed or unverified for transactionId={}",
                        WebAuthnCeremonySupport.sanitizeForLog(transactionId));
                throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Biometric verification failed.");
            }
            WebAuthnCredential stored = credentials.findByCredentialId(result.getCredential().getCredentialId().getBase64Url())
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Biometric credential is not registered."));
            User user = stored.getUser();
            if (user == null || !user.isEnabled() || user.isAccountLocked()) {
                log.warn("WebAuthn login rejected: userId={} is locked or disabled", user != null ? user.getId() : null);
                throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Account is unavailable.");
            }
            stored.setSignatureCount(result.getSignatureCount());
            stored.setLastUsedAt(LocalDateTime.now(clock));
            credentials.save(stored);
            log.info("WebAuthn assertion verified successfully for userId={}, credentialId={}",
                    user.getId(), stored.getCredentialId());
            return user;
        } catch (AssertionFailedException | IllegalArgumentException | IOException ex) {
            log.warn("WebAuthn assertion failed for transactionId={}: {}",
                    WebAuthnCeremonySupport.sanitizeForLog(transactionId), ex.getMessage());
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Biometric verification failed.", ex);
        }
    }
}
