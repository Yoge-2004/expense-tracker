package com.example.expensetracker.domain.user.service.webauthn;

import com.example.expensetracker.domain.user.model.WebAuthnCredential;
import com.example.expensetracker.domain.user.security.WebAuthnCredentialRepositoryAdapter;
import com.yubico.webauthn.RelyingParty;
import com.yubico.webauthn.data.ByteArray;
import com.yubico.webauthn.data.RelyingPartyIdentity;
import com.yubico.webauthn.data.exception.Base64UrlException;

import java.net.URI;
import java.security.SecureRandom;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * Pure WebAuthn configuration, origin normalization, input validation,
 * user-handle resolution, and label/log sanitization helpers for {@link WebAuthnServiceImpl}.
 */
final class WebAuthnCeremonySupport {

    static final int MAX_CREDENTIALS_PER_USER = 20;
    static final int MAX_PAYLOAD_LENGTH = 65_536;
    static final int MAX_TRANSACTION_ID_LENGTH = 64;
    static final int MAX_LABEL_LENGTH = 120;

    private static final String DEFAULT_RP_ID = "cozy-narwhal-3099ad.netlify.app";
    private static final String DEFAULT_ORIGIN = "https://cozy-narwhal-3099ad.netlify.app";

    private WebAuthnCeremonySupport() {
    }

    static RelyingParty buildRelyingParty(
            String rpId,
            String originConfig,
            WebAuthnCredentialRepositoryAdapter credentialRepository) {
        String resolvedRpId = (rpId != null && !rpId.isBlank()) ? rpId.trim() : DEFAULT_RP_ID;
        Set<String> allowedOrigins = parseAllowedOrigins(originConfig);
        return RelyingParty.builder()
                .identity(RelyingPartyIdentity.builder().id(resolvedRpId).name("Expense Tracker Pro").build())
                .credentialRepository(credentialRepository)
                .origins(allowedOrigins)
                .allowUntrustedAttestation(true)
                .validateSignatureCounter(true)
                .build();
    }

    static byte[] resolveUserHandle(List<WebAuthnCredential> existingCredentials, SecureRandom secureRandom) {
        return existingCredentials.stream()
                .findFirst()
                .map(c -> {
                    try {
                        return ByteArray.fromBase64Url(c.getUserHandle()).getBytes();
                    } catch (Base64UrlException e) {
                        return null;
                    }
                })
                .orElseGet(() -> {
                    byte[] handle = new byte[32];
                    secureRandom.nextBytes(handle);
                    return handle;
                });
    }

    static void validateCeremonyInputs(String transactionId, String payloadJson, String payloadName) {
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

    static String sanitizeLabel(String label, int nextIndex) {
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

    static String sanitizeForLog(String value) {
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

    private static Set<String> parseAllowedOrigins(String originConfig) {
        Set<String> allowed = Arrays.stream((originConfig == null ? "" : originConfig).split(","))
                .map(String::trim)
                .map(WebAuthnCeremonySupport::normalizeOrigin)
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
}
