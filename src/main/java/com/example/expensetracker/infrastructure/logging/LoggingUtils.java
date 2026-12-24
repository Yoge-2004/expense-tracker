package com.example.expensetracker.infrastructure.logging;

/**
 * Utility methods for safe and production-ready log sanitization.
 */
public final class LoggingUtils {

    private LoggingUtils() {}

    /**
     * Masks an email address for privacy-safe logging.
     * Example: "john.doe@example.com" -> "j***e@example.com"
     *
     * @param email the email address to mask
     * @return the masked email string
     */
    public static String maskEmail(String email) {
        if (email == null || email.isBlank()) {
            return "[empty]";
        }
        String clean = email.trim();
        int atIndex = clean.indexOf('@');
        if (atIndex <= 1) {
            return "***" + (atIndex >= 0 ? clean.substring(atIndex) : "");
        }
        String local = clean.substring(0, atIndex);
        String domain = clean.substring(atIndex);
        if (local.length() == 2) {
            return local.charAt(0) + "***" + domain;
        }
        return local.charAt(0) + "***" + local.charAt(local.length() - 1) + domain;
    }

    /**
     * Sanitizes a log message string by replacing carriage returns and line feeds (including CRLF)
     * with a single underscore to prevent log injection / log forging.
     *
     * @param value raw input string
     * @return sanitized string
     */
    public static String sanitize(String value) {
        if (value == null) {
            return "";
        }
        int len = value.length();
        int first = -1;
        for (int i = 0; i < len; i++) {
            char c = value.charAt(i);
            if (c == '\r' || c == '\n') {
                first = i;
                break;
            }
        }
        if (first < 0) {
            return value;
        }
        StringBuilder sb = new StringBuilder(len);
        sb.append(value, 0, first);
        for (int i = first; i < len; i++) {
            char c = value.charAt(i);
            if (c == '\r') {
                sb.append('_');
                if (i + 1 < len && value.charAt(i + 1) == '\n') {
                    i++;
                }
            } else if (c == '\n') {
                sb.append('_');
            } else {
                sb.append(c);
            }
        }
        return sb.toString();
    }

    /**
     * Sanitizes a log field by stripping all ISO control characters and capping length to
     * {@code maxLength} characters (appending {@code "..."} when truncated).
     *
     * @param value     raw input string
     * @param maxLength maximum number of characters to retain before truncation
     * @return sanitized, length-bounded log value
     */
    public static String sanitize(String value, int maxLength) {
        if (value == null || value.isEmpty() || maxLength <= 0) {
            return "";
        }
        StringBuilder out = new StringBuilder(Math.min(value.length(), maxLength + 3));
        boolean truncated = false;
        for (int i = 0; i < value.length(); i++) {
            char ch = value.charAt(i);
            if (Character.isISOControl(ch)) {
                continue;
            }
            if (out.length() >= maxLength) {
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
}
