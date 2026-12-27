package com.example.expensetracker.infrastructure.security.web;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;

/**
 * Adversarial unit tests for {@link CsrfTokenSigner} covering HKDF derivation,
 * session binding, token structure, and constant-time tamper rejection.
 */
class CsrfTokenSignerTest {

    private static final String SECRET = "super-secret-signing-key-material-32bytes";
    private static final String SESSION_A = "jwt-session-token-alpha";
    private static final String SESSION_B = "jwt-session-token-beta";

    @Test
    void createTokenProducesExpectedFormatAndDistinctNonces() {
        CsrfTokenSigner signer = new CsrfTokenSigner();
        signer.initializeKey(SECRET);

        String first = signer.createToken(SESSION_A, SECRET);
        String second = signer.createToken(SESSION_A, SECRET);

        assertEquals(87, first.length());
        assertEquals(43, first.indexOf('.'));
        assertEquals(43, first.lastIndexOf('.'));
        assertNotEquals(first, second);
        assertTrue(signer.isSignedTokenValid(SESSION_A, first, SECRET));
        assertTrue(signer.isDoubleSubmitValid(SESSION_A, first, first, SECRET));
    }

    @Test
    void createTokenRejectsNullOrBlankSessionToken() {
        CsrfTokenSigner signer = new CsrfTokenSigner();
        assertThrows(IllegalArgumentException.class, () -> signer.createToken(null, SECRET));
        assertThrows(IllegalArgumentException.class, () -> signer.createToken("   ", SECRET));
    }

    @Test
    void rejectsCrossSessionReplayAndSingleCharacterTampering() {
        CsrfTokenSigner signer = new CsrfTokenSigner();
        signer.initializeKey(SECRET);
        String token = signer.createToken(SESSION_A, SECRET);

        assertFalse(signer.isSignedTokenValid(SESSION_B, token, SECRET));
        assertFalse(signer.isDoubleSubmitValid(SESSION_B, token, token, SECRET));

        String tamperedNonce = flipChar(token, 0);
        String tamperedMac = flipChar(token, token.length() - 1);
        assertFalse(signer.isSignedTokenValid(SESSION_A, tamperedNonce, SECRET));
        assertFalse(signer.isSignedTokenValid(SESSION_A, tamperedMac, SECRET));
        assertFalse(signer.isDoubleSubmitValid(SESSION_A, token, tamperedMac, SECRET));
        assertFalse(signer.isDoubleSubmitValid(SESSION_A, tamperedMac, token, SECRET));
    }

    @Test
    void rejectsMalformedTokenShapesAndNullInputs() {
        CsrfTokenSigner signer = new CsrfTokenSigner();
        signer.initializeKey(SECRET);
        String valid = signer.createToken(SESSION_A, SECRET);

        assertFalse(signer.isSignedTokenValid(null, valid, SECRET));
        assertFalse(signer.isSignedTokenValid(" ", valid, SECRET));
        assertFalse(signer.isSignedTokenValid(SESSION_A, null, SECRET));
        assertFalse(signer.isSignedTokenValid(SESSION_A, valid + "x", SECRET));
        assertFalse(signer.isSignedTokenValid(SESSION_A, "a".repeat(87), SECRET));
        assertFalse(signer.isSignedTokenValid(SESSION_A, "a".repeat(42) + "." + "b".repeat(44), SECRET));
        assertFalse(signer.isSignedTokenValid(SESSION_A, "a".repeat(43) + "." + "b".repeat(20) + "." + "c".repeat(22), SECRET));
        assertFalse(signer.isDoubleSubmitValid(SESSION_A, null, valid, SECRET));
        assertFalse(signer.isDoubleSubmitValid(SESSION_A, valid, null, SECRET));
    }

    @Test
    void sameConfiguredSecretValidatesAcrossSignerInstancesWhileBlankSecretIsolates() {
        CsrfTokenSigner signer1 = new CsrfTokenSigner();
        CsrfTokenSigner signer2 = new CsrfTokenSigner();
        signer1.initializeKey("  " + SECRET + "  ");
        signer2.initializeKey(SECRET);

        String shared = signer1.createToken(SESSION_A, SECRET);
        assertTrue(signer2.isSignedTokenValid(SESSION_A, shared, SECRET));

        CsrfTokenSigner ephemeral1 = new CsrfTokenSigner();
        CsrfTokenSigner ephemeral2 = new CsrfTokenSigner();
        String ephToken = ephemeral1.createToken(SESSION_A, "   ");
        assertTrue(ephemeral1.isSignedTokenValid(SESSION_A, ephToken, null));
        assertFalse(ephemeral2.isSignedTokenValid(SESSION_A, ephToken, null));
    }

    private static String flipChar(String value, int index) {
        char ch = value.charAt(index);
        char replacement = ch == 'A' ? 'B' : 'A';
        return value.substring(0, index) + replacement + value.substring(index + 1);
    }
}
