package com.example.expensetracker.infrastructure.security.bruteforce;

import com.example.expensetracker.infrastructure.security.ip.ClientIpResolver;
import jakarta.servlet.http.HttpServletRequest;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.Locale;

/**
 * Identifier normalization, SHA-256 key hashing, and store-key formatting helpers
 * for {@link LoginAttemptGuard}.
 */
final class LoginAttemptKeyNormalizer {

    private static final int MAX_RAW_KEY_LENGTH = 254;
    private static final HexFormat HEX = HexFormat.of();

    private LoginAttemptKeyNormalizer() {
    }

    /**
     * Normalizes an account identifier using Unicode-aware stripping and root-locale lowercasing.
     * Identifiers exceeding {@value #MAX_RAW_KEY_LENGTH} characters are SHA-256 hashed so distinct
     * long inputs sharing a prefix never collide on the same lockout bucket.
     */
    static String normalize(String identifier) {
        if (identifier == null) {
            return "";
        }
        String stripped = stripUnicodeSpaces(identifier);
        if (stripped.isEmpty()) {
            return "";
        }
        String normalized = stripped.toLowerCase(Locale.ROOT);
        if (normalized.length() <= MAX_RAW_KEY_LENGTH) {
            return normalized;
        }
        return "sha256:" + sha256Hex(normalized);
    }

    static String accountKey(String normalizedIdentifier) {
        return "acct:" + normalizedIdentifier;
    }

    static String clientKey(String normalizedIdentifier, HttpServletRequest request, ClientIpResolver resolver) {
        return "ip:" + resolveClientAddress(request, resolver) + "|" + normalizedIdentifier;
    }

    private static String resolveClientAddress(HttpServletRequest request, ClientIpResolver resolver) {
        if (request == null) {
            return "unknown";
        }
        String address = resolver != null ? resolver.resolve(request) : request.getRemoteAddr();
        return address == null || address.isBlank() ? "unknown" : address.strip();
    }

    private static String stripUnicodeSpaces(String value) {
        int start = 0;
        int end = value.length();
        while (start < end) {
            int cp = value.codePointAt(start);
            if (!Character.isWhitespace(cp) && !Character.isSpaceChar(cp)) {
                break;
            }
            start += Character.charCount(cp);
        }
        while (end > start) {
            int cp = value.codePointBefore(end);
            if (!Character.isWhitespace(cp) && !Character.isSpaceChar(cp)) {
                break;
            }
            end -= Character.charCount(cp);
        }
        return value.substring(start, end);
    }

    private static String sha256Hex(String value) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            return HEX.formatHex(digest.digest(value.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException("SHA-256 MessageDigest unavailable", ex);
        }
    }
}
