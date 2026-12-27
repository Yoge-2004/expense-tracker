package com.example.expensetracker.infrastructure.security.web;

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Base64;
import javax.crypto.KDF;
import javax.crypto.Mac;
import javax.crypto.SecretKey;
import javax.crypto.spec.HKDFParameterSpec;
import javax.crypto.spec.SecretKeySpec;

/**
 * HKDF-SHA256 key derivation and constant-time HMAC-SHA256 CSRF token signer/validator
 * (SRP extraction from {@link BrowserSessionCookieService}).
 */
final class CsrfTokenSigner {

    private static final int NONCE_BYTES = 32;
    private static final int BASE64URL_32_BYTES_LEN = 43;
    private static final int EXPECTED_CSRF_TOKEN_LEN = BASE64URL_32_BYTES_LEN + 1 + BASE64URL_32_BYTES_LEN;
    private static final byte[] HKDF_SALT = "expense-tracker-csrf-salt-v1".getBytes(StandardCharsets.UTF_8);
    private static final byte[] HKDF_INFO = "expense-tracker-csrf-hmac-key-v1".getBytes(StandardCharsets.UTF_8);

    private final SecureRandom secureRandom = new SecureRandom();
    private volatile SecretKey csrfSigningKey;

    void initializeKey(String configuredSecret) {
        this.csrfSigningKey = deriveCsrfSigningKey(configuredSecret);
    }

    String createToken(String sessionToken, String configuredSecret) {
        if (sessionToken == null || sessionToken.isBlank()) {
            throw new IllegalArgumentException("Session token must not be blank when issuing a CSRF token");
        }
        byte[] bytes = new byte[NONCE_BYTES];
        secureRandom.nextBytes(bytes);
        String nonce = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        return nonce + "." + csrfMac(sessionToken, nonce, configuredSecret);
    }

    boolean isSignedTokenValid(String sessionToken, String submittedToken, String configuredSecret) {
        if (sessionToken == null || sessionToken.isBlank()
                || submittedToken == null
                || submittedToken.length() != EXPECTED_CSRF_TOKEN_LEN) {
            return false;
        }
        int separator = submittedToken.indexOf('.');
        if (separator != BASE64URL_32_BYTES_LEN || submittedToken.lastIndexOf('.') != BASE64URL_32_BYTES_LEN) {
            return false;
        }
        String nonce = submittedToken.substring(0, separator);
        String suppliedMac = submittedToken.substring(separator + 1);
        return constantTimeEquals(suppliedMac, csrfMac(sessionToken, nonce, configuredSecret));
    }

    boolean isDoubleSubmitValid(
            String sessionToken, String submittedToken, String cookieToken, String configuredSecret) {
        if (submittedToken == null || cookieToken == null || !constantTimeEquals(submittedToken, cookieToken)) {
            return false;
        }
        return isSignedTokenValid(sessionToken, cookieToken, configuredSecret);
    }

    private String csrfMac(String sessionToken, String nonce, String configuredSecret) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(getOrInitKey(configuredSecret));
            mac.update(sessionToken.getBytes(StandardCharsets.UTF_8));
            mac.update((byte) ':');
            mac.update(nonce.getBytes(StandardCharsets.UTF_8));
            return Base64.getUrlEncoder().withoutPadding().encodeToString(mac.doFinal());
        } catch (GeneralSecurityException exception) {
            throw new IllegalStateException("Unable to generate browser CSRF token", exception);
        }
    }

    private SecretKey getOrInitKey(String configuredSecret) {
        SecretKey key = this.csrfSigningKey;
        if (key == null) {
            key = deriveCsrfSigningKey(configuredSecret);
            this.csrfSigningKey = key;
        }
        return key;
    }

    private SecretKey deriveCsrfSigningKey(String configuredSecret) {
        byte[] ikm;
        if (configuredSecret != null && !configuredSecret.isBlank()) {
            ikm = configuredSecret.trim().getBytes(StandardCharsets.UTF_8);
        } else {
            ikm = new byte[32];
            secureRandom.nextBytes(ikm);
        }
        try {
            KDF hkdf = KDF.getInstance("HKDF-SHA256");
            HKDFParameterSpec spec = HKDFParameterSpec.ofExtract()
                    .addIKM(ikm)
                    .addSalt(HKDF_SALT)
                    .thenExpand(HKDF_INFO, 32);
            return hkdf.deriveKey("HmacSHA256", spec);
        } catch (GeneralSecurityException _) {
            return new SecretKeySpec(ikm, "HmacSHA256");
        }
    }

    private static boolean constantTimeEquals(String left, String right) {
        return MessageDigest.isEqual(
                left.getBytes(StandardCharsets.UTF_8), right.getBytes(StandardCharsets.UTF_8));
    }
}
