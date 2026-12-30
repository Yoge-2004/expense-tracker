package com.example.expensetracker.domain.emailalert.service;

import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Base64;
import javax.crypto.Cipher;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * AES-256-GCM cipher for encrypting per-user IMAP app passwords at rest.
 *
 * <p>Requires {@code email.alerts.encryption-key} (or env {@code EMAIL_ALERTS_ENCRYPTION_KEY})
 * to be configured before saving or reading credentials. Uses a fresh 96-bit IV per ciphertext.</p>
 */
@Component
public class ImapCredentialCipher {

    private static final String ALGORITHM = "AES/GCM/NoPadding";
    private static final int IV_LENGTH_BYTES = 12;
    private static final int TAG_LENGTH_BITS = 128;

    private final String rawKey;
    private final SecureRandom secureRandom = new SecureRandom();

    public ImapCredentialCipher(
            @Value("${email.alerts.encryption-key:${EMAIL_ALERTS_ENCRYPTION_KEY:}}") String rawKey) {
        this.rawKey = rawKey == null ? "" : rawKey.trim();
    }

    /** Returns true when a server encryption key is configured. */
    public boolean isConfigured() {
        return !rawKey.isEmpty();
    }

    /** Encrypts a plaintext secret into Base64({@code IV || ciphertext || tag}). */
    public String encrypt(String plaintext) {
        try {
            SecretKey key = deriveKey();
            byte[] iv = new byte[IV_LENGTH_BYTES];
            secureRandom.nextBytes(iv);
            Cipher cipher = Cipher.getInstance(ALGORITHM);
            cipher.init(Cipher.ENCRYPT_MODE, key, new GCMParameterSpec(TAG_LENGTH_BITS, iv));
            byte[] ciphertext = cipher.doFinal(plaintext.getBytes(StandardCharsets.UTF_8));
            ByteBuffer buffer = ByteBuffer.allocate(iv.length + ciphertext.length);
            buffer.put(iv);
            buffer.put(ciphertext);
            return Base64.getEncoder().encodeToString(buffer.array());
        } catch (IllegalStateException ex) {
            throw ex;
        } catch (Exception ex) {
            throw new IllegalStateException("Failed to encrypt IMAP credential", ex);
        }
    }

    /** Decrypts a Base64({@code IV || ciphertext || tag}) secret produced by {@link #encrypt}. */
    public String decrypt(String encoded) {
        try {
            SecretKey key = deriveKey();
            byte[] payload = Base64.getDecoder().decode(encoded);
            if (payload.length <= IV_LENGTH_BYTES) {
                throw new IllegalStateException("Encrypted IMAP credential is malformed");
            }
            ByteBuffer buffer = ByteBuffer.wrap(payload);
            byte[] iv = new byte[IV_LENGTH_BYTES];
            buffer.get(iv);
            byte[] ciphertext = new byte[buffer.remaining()];
            buffer.get(ciphertext);
            Cipher cipher = Cipher.getInstance(ALGORITHM);
            cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(TAG_LENGTH_BITS, iv));
            return new String(cipher.doFinal(ciphertext), StandardCharsets.UTF_8);
        } catch (IllegalStateException ex) {
            throw ex;
        } catch (Exception ex) {
            throw new IllegalStateException("Failed to decrypt IMAP credential", ex);
        }
    }

    private SecretKey deriveKey() throws Exception {
        if (rawKey.isEmpty()) {
            throw new IllegalStateException(
                    "EMAIL_ALERTS_ENCRYPTION_KEY is required to store IMAP app passwords securely");
        }
        byte[] digest = MessageDigest.getInstance("SHA-256")
                .digest(rawKey.getBytes(StandardCharsets.UTF_8));
        return new SecretKeySpec(digest, "AES");
    }
}
