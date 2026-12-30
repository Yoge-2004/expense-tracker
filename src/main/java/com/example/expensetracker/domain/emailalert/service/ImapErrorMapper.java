package com.example.expensetracker.domain.emailalert.service;

import jakarta.mail.AuthenticationFailedException;
import java.net.SocketTimeoutException;
import java.net.UnknownHostException;
import java.util.Locale;
import javax.net.ssl.SSLHandshakeException;

/**
 * Translates low-level Jakarta Mail, TLS, DNS, and configuration exceptions into
 * concise, user-friendly messages without exposing internal stack traces or secrets.
 */
public final class ImapErrorMapper {

    private ImapErrorMapper() {}

    /** Returns a calm, actionable error message safe to display in the mobile or web UI. */
    public static String toFriendlyMessage(Throwable ex) {
        if (ex == null) return "Could not sync email alerts right now. Please try again.";

        Throwable cursor = ex;
        while (cursor != null) {
            if (cursor instanceof AuthenticationFailedException) {
                return "Login rejected by mail server. Verify your email address and use an App Password (not your regular login password).";
            }
            if (cursor instanceof UnknownHostException) {
                return "Mail server not found. Check the IMAP host name (for example, imap.gmail.com) and try again.";
            }
            if (cursor instanceof SocketTimeoutException) {
                return "Connection to the mail server timed out. Check your internet connection and verify port 993 is open.";
            }
            if (cursor instanceof SSLHandshakeException) {
                return "Secure TLS connection failed. Confirm the IMAP server supports SSL/TLS on port 993.";
            }
            cursor = cursor.getCause();
        }

        String msg = ex.getMessage() == null ? "" : ex.getMessage();
        String lower = msg.toLowerCase(Locale.ROOT);
        if (lower.contains("email_alerts_encryption_key")) {
            return "Email alert encryption is not configured on the server yet. Please contact support or set EMAIL_ALERTS_ENCRYPTION_KEY.";
        }
        if (lower.contains("public mail server")) {
            return "For security, only public mail servers are allowed (local or private network addresses are blocked).";
        }
        if (lower.contains("application-specific password") || lower.contains("invalid credentials") || lower.contains("auth")) {
            return "Login rejected by mail server. Generate a fresh App Password and make sure IMAP access is enabled.";
        }
        if (lower.contains("timed out") || lower.contains("timeout")) {
            return "Connection to the mail server timed out. Please try again in a moment.";
        }
        if (lower.contains("connection refused") || lower.contains("couldn't connect")) {
            return "Could not reach the mail server. Check the IMAP host and port (usually 993).";
        }
        return "Could not sync email alerts right now. Please verify your IMAP settings and try again.";
    }
}
