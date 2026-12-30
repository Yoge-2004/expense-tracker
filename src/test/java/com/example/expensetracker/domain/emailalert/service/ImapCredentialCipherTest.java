package com.example.expensetracker.domain.emailalert.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import org.junit.jupiter.api.Test;

class ImapCredentialCipherTest {

    @Test
    void encryptsAndDecryptsRoundTripWithUniqueIvPerCall() {
        ImapCredentialCipher cipher = new ImapCredentialCipher("test-server-secret-key-2026");
        String first = cipher.encrypt("abcd efgh ijkl mnop");
        String second = cipher.encrypt("abcd efgh ijkl mnop");
        assertNotEquals(first, second);
        assertNotEquals("abcd efgh ijkl mnop", first);
        assertEquals("abcd efgh ijkl mnop", cipher.decrypt(first));
        assertEquals("abcd efgh ijkl mnop", cipher.decrypt(second));
    }

    @Test
    void failsClosedWhenEncryptionKeyIsMissing() {
        ImapCredentialCipher cipher = new ImapCredentialCipher("");
        assertFalse(cipher.isConfigured());
        assertThrows(IllegalStateException.class, () -> cipher.encrypt("secret"));
        assertThrows(IllegalStateException.class, () -> cipher.decrypt("AAAA"));
    }

    @Test
    void rejectsMalformedCiphertext() {
        ImapCredentialCipher cipher = new ImapCredentialCipher("valid-key");
        assertThrows(IllegalStateException.class, () -> cipher.decrypt("AAAA"));
    }
}
