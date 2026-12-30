package com.example.expensetracker.domain.emailalert.service;

import static org.junit.jupiter.api.Assertions.assertTrue;

import jakarta.mail.AuthenticationFailedException;
import java.net.SocketTimeoutException;
import java.net.UnknownHostException;
import javax.net.ssl.SSLHandshakeException;
import org.junit.jupiter.api.Test;

class ImapErrorMapperTest {

    @Test
    void mapsAuthenticationFailureToAppPasswordHint() {
        String msg = ImapErrorMapper.toFriendlyMessage(new AuthenticationFailedException("535-5.7.8"));
        assertTrue(msg.contains("App Password"));
    }

    @Test
    void mapsNetworkDnsTimeoutAndSslFailures() {
        assertTrue(ImapErrorMapper.toFriendlyMessage(new UnknownHostException("bad.host")).contains("not found"));
        assertTrue(ImapErrorMapper.toFriendlyMessage(new SocketTimeoutException("read timed out")).contains("timed out"));
        assertTrue(ImapErrorMapper.toFriendlyMessage(new SSLHandshakeException("PKIX")).contains("TLS"));
    }

    @Test
    void mapsMissingEncryptionKeyAndSsrfBlock() {
        assertTrue(ImapErrorMapper.toFriendlyMessage(
            new IllegalStateException("EMAIL_ALERTS_ENCRYPTION_KEY is required")
        ).contains("encryption"));
        assertTrue(ImapErrorMapper.toFriendlyMessage(
            new IllegalArgumentException("IMAP host must resolve to a public mail server")
        ).contains("public mail servers"));
    }
}
