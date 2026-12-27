package com.example.expensetracker.domain.user.service.webauthn;

import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.model.WebAuthnCredential;
import com.example.expensetracker.domain.user.repository.WebAuthnChallengeRepository;
import com.example.expensetracker.domain.user.repository.WebAuthnCredentialRepository;
import com.example.expensetracker.domain.user.security.WebAuthnCredentialRepositoryAdapter;
import com.example.expensetracker.infrastructure.security.jwt.JwtService;
import com.yubico.webauthn.RelyingParty;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Clock;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Default {@link WebAuthnService} implementation managing passkey registration,
 * login assertions, recovery verification, credential listing/revocation, and JWT issuance.
 * Delegates cryptographic ceremonies to {@link WebAuthnCeremonyExecutor}, challenge
 * lifecycle to {@link WebAuthnChallengeStore}, and RP setup to {@link WebAuthnCeremonySupport}.
 */
@Slf4j
@Service
@Transactional(readOnly = true)
public class WebAuthnServiceImpl implements WebAuthnService {

    static final int MAX_CREDENTIALS_PER_USER = WebAuthnCeremonySupport.MAX_CREDENTIALS_PER_USER;
    static final int MAX_PAYLOAD_LENGTH = WebAuthnCeremonySupport.MAX_PAYLOAD_LENGTH;
    static final int MAX_TRANSACTION_ID_LENGTH = WebAuthnCeremonySupport.MAX_TRANSACTION_ID_LENGTH;
    static final int MAX_LABEL_LENGTH = WebAuthnCeremonySupport.MAX_LABEL_LENGTH;

    private final WebAuthnCredentialRepository credentials;
    private final JwtService jwtService;
    private final WebAuthnCeremonyExecutor ceremonyExecutor;

    @Autowired
    public WebAuthnServiceImpl(
            WebAuthnChallengeRepository challenges,
            WebAuthnCredentialRepository credentials,
            JwtService jwtService,
            WebAuthnCredentialRepositoryAdapter credentialRepository,
            @Value("${app.webauthn.rp-id:cozy-narwhal-3099ad.netlify.app}") String rpId,
            @Value("${app.webauthn.origin:https://cozy-narwhal-3099ad.netlify.app}") String origin,
            ObjectProvider<Clock> clockProvider) {
        this(challenges, credentials, jwtService, credentialRepository, rpId, origin,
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
        this.credentials = credentials;
        this.jwtService = jwtService;
        Clock resolvedClock = clock != null ? clock : Clock.systemUTC();
        WebAuthnChallengeStore challengeStore = new WebAuthnChallengeStore(challenges, resolvedClock);
        RelyingParty relyingParty = WebAuthnCeremonySupport.buildRelyingParty(rpId, origin, credentialRepository);
        this.ceremonyExecutor = new WebAuthnCeremonyExecutor(
                credentials, credentialRepository, relyingParty, challengeStore, resolvedClock);
    }

    @Override
    @Transactional
    public Map<String, String> startRegistration(User user) {
        return ceremonyExecutor.startRegistration(user);
    }

    @Override
    @Transactional(noRollbackFor = ResponseStatusException.class)
    public void finishRegistration(User user, String transactionId, String credentialJson) {
        ceremonyExecutor.finishRegistration(user, transactionId, credentialJson, null);
    }

    @Override
    @Transactional(noRollbackFor = ResponseStatusException.class)
    public void finishRegistration(User user, String transactionId, String credentialJson, String label) {
        ceremonyExecutor.finishRegistration(user, transactionId, credentialJson, label);
    }

    @Override
    @Transactional
    public Map<String, String> startAuthentication() {
        return ceremonyExecutor.startAuthentication(null);
    }

    @Override
    @Transactional
    public Map<String, String> startAuthentication(String identifier) {
        return ceremonyExecutor.startAuthentication(identifier);
    }

    @Override
    @Transactional(noRollbackFor = ResponseStatusException.class)
    public Map<String, Object> finishAuthentication(String transactionId, String assertionJson) {
        User user = ceremonyExecutor.verifyAssertion(transactionId, assertionJson);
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
        return ceremonyExecutor.verifyAssertion(transactionId, assertionJson);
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
        return user != null && user.getId() != null && credentials.existsByUserId(user.getId());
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

    /** Sanitizes a passkey label or falls back to a numbered passkey name. */
    public static String sanitizeLabel(String label, int nextIndex) {
        return WebAuthnCeremonySupport.sanitizeLabel(label, nextIndex);
    }
}
