package com.example.expensetracker.infrastructure.exception;

/**
 * Utility for sanitizing untrusted strings before writing them to application logs or error responses.
 *
 * <p>Strips CRLF and all ISO control characters to prevent log forging and bounds output length.</p>
 */
final class ExceptionLogSanitizer {

    static final int DEFAULT_LOG_MAX_LENGTH = 256;

    private ExceptionLogSanitizer() {
    }

    /**
     * Sanitizes an arbitrary value for log output using {@link #DEFAULT_LOG_MAX_LENGTH}.
     *
     * @param value untrusted value, may be {@code null}
     * @return sanitized string (never {@code null})
     */
    static String sanitize(Object value) {
        return sanitize(value != null ? value.toString() : null, DEFAULT_LOG_MAX_LENGTH);
    }

    /**
     * Strips ISO control characters (including CR/LF) and truncates the result to {@code maxLength}.
     *
     * @param value     untrusted string, may be {@code null}
     * @param maxLength maximum length before appending {@code "..."}
     * @return sanitized string (never {@code null})
     */
    static String sanitize(String value, int maxLength) {
        if (value == null || value.isEmpty()) {
            return "";
        }
        int cap = Math.max(0, maxLength);
        StringBuilder out = new StringBuilder(Math.min(value.length(), cap + 3));
        boolean truncated = false;
        for (int i = 0; i < value.length(); i++) {
            char ch = value.charAt(i);
            if (Character.isISOControl(ch)) {
                continue;
            }
            if (out.length() >= cap) {
                truncated = true;
                break;
            }
            out.append(ch);
        }
        if (truncated) {
            out.append("...");
        }
        return out.toString();
    }

    /**
     * Safely extracts and trims the first line of a potentially multi-line message without risking
     * empty-array indexing on newline-only strings.
     *
     * @param value raw message, may be {@code null}
     * @return trimmed first line, or {@code ""} when absent
     */
    static String firstLine(String value) {
        if (value == null || value.isEmpty()) {
            return "";
        }
        int cr = value.indexOf('\r');
        int lf = value.indexOf('\n');
        int end = value.length();
        if (cr >= 0) {
            end = Math.min(end, cr);
        }
        if (lf >= 0) {
            end = Math.min(end, lf);
        }
        return value.substring(0, end).trim();
    }
}
