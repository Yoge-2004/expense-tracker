package com.example.expensetracker.domain.user.service;


import com.example.expensetracker.domain.user.service.webauthn.WebAuthnServiceImpl;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.model.WebAuthnChallenge;
import com.example.expensetracker.domain.user.model.WebAuthnCredential;
import com.example.expensetracker.domain.user.repository.WebAuthnChallengeRepository;
import com.example.expensetracker.domain.user.repository.WebAuthnCredentialRepository;
import com.example.expensetracker.infrastructure.security.JwtService;
import com.example.expensetracker.domain.user.security.WebAuthnCredentialRepositoryAdapter;




@ExtendWith(MockitoExtension.class)
class WebAuthnServiceImplTest {

    @Mock private WebAuthnChallengeRepository challenges;
    @Mock private WebAuthnCredentialRepository credentials;
    @Mock private JwtService jwtService;
    @Mock private WebAuthnCredentialRepositoryAdapter credentialRepositoryAdapter;

    private WebAuthnServiceImpl service;
    private User testUser;

    @BeforeEach
    void setUp() {
        service = new WebAuthnServiceImpl(
                challenges,
                credentials,
                jwtService,
                credentialRepositoryAdapter,
                "localhost",
                "http://localhost:8080"
        );

        testUser = new User();
        testUser.setId(10L);
        testUser.setEmail("alice@test.com");
        testUser.setName("Alice");
    }

    @Test
    @DisplayName("isWebAuthnEnabled returns true when user has registered credentials")
    void isWebAuthnEnabled_hasCredentials_returnsTrue() {
        WebAuthnCredential cred = new WebAuthnCredential();
        cred.setId(1L);
        when(credentials.findByUserId(10L)).thenReturn(List.of(cred));
        assertTrue(service.isWebAuthnEnabled(testUser));
    }

    @Test
    @DisplayName("isWebAuthnEnabled returns false when user has no registered credentials")
    void isWebAuthnEnabled_noCredentials_returnsFalse() {
        when(credentials.findByUserId(10L)).thenReturn(Collections.emptyList());
        assertFalse(service.isWebAuthnEnabled(testUser));
    }

    @Test
    @DisplayName("isWebAuthnEnabled returns false for null user or null userId")
    void isWebAuthnEnabled_nullUser_returnsFalse() {
        assertFalse(service.isWebAuthnEnabled(null));
        User emptyUser = new User();
        assertFalse(service.isWebAuthnEnabled(emptyUser));
    }

    @Test
    @DisplayName("startRegistration generates registration challenge and transaction ID")
    void startRegistration_generatesChallenge() {
        when(credentials.findByUserId(10L)).thenReturn(Collections.emptyList());

        Map<String, String> response = service.startRegistration(testUser);

        assertNotNull(response);
        assertTrue(response.containsKey("transactionId"));
        assertTrue(response.containsKey("publicKey"));
        verify(challenges).save(any(WebAuthnChallenge.class));
    }

    @Test
    @DisplayName("startAuthentication generates assertion challenge and transaction ID")
    void startAuthentication_generatesChallenge() {
        Map<String, String> response = service.startAuthentication();

        assertNotNull(response);
        assertTrue(response.containsKey("transactionId"));
        assertTrue(response.containsKey("publicKey"));
        verify(challenges).save(any(WebAuthnChallenge.class));
    }

    @Test
    @DisplayName("disableForUser removes all user credentials")
    void disableForUser_deletesCredentials() {
        WebAuthnCredential cred = new WebAuthnCredential();
        cred.setId(1L);
        when(credentials.findByUserId(10L)).thenReturn(List.of(cred));

        service.disableForUser(testUser);

        verify(credentials).deleteAll(List.of(cred));
    }

    @Test
    @DisplayName("startRegistration: null user or userId throws IllegalArgumentException")
    void startRegistration_nullUser_throwsException() {
        assertThrows(IllegalArgumentException.class, () -> service.startRegistration(null));
        User noId = new User();
        assertThrows(IllegalArgumentException.class, () -> service.startRegistration(noId));
    }

    @Test
    @DisplayName("finishRegistration: null user, blank transactionId, or blank json throws IllegalArgumentException")
    void finishRegistration_invalidArgs_throwsException() {
        assertThrows(IllegalArgumentException.class, () -> service.finishRegistration(null, "tx1", "{}"));
        User noId = new User();
        assertThrows(IllegalArgumentException.class, () -> service.finishRegistration(noId, "tx1", "{}"));
        assertThrows(IllegalArgumentException.class, () -> service.finishRegistration(testUser, null, "{}"));
        assertThrows(IllegalArgumentException.class, () -> service.finishRegistration(testUser, "   ", "{}"));
        assertThrows(IllegalArgumentException.class, () -> service.finishRegistration(testUser, "tx1", null));
        assertThrows(IllegalArgumentException.class, () -> service.finishRegistration(testUser, "tx1", "   "));
    }

    @Test
    @DisplayName("finishAuthentication: blank transactionId or blank assertionJson throws IllegalArgumentException")
    void finishAuthentication_invalidArgs_throwsException() {
        assertThrows(IllegalArgumentException.class, () -> service.finishAuthentication(null, "{}"));
        assertThrows(IllegalArgumentException.class, () -> service.finishAuthentication("   ", "{}"));
        assertThrows(IllegalArgumentException.class, () -> service.finishAuthentication("tx1", null));
        assertThrows(IllegalArgumentException.class, () -> service.finishAuthentication("tx1", "   "));
    }

    @Test
    @DisplayName("startAuthentication with identifier returns targeted allowCredentials when user has passkeys")
    void startAuthentication_withIdentifier_includesAllowCredentials() {
        com.yubico.webauthn.data.PublicKeyCredentialDescriptor descriptor =
                com.yubico.webauthn.data.PublicKeyCredentialDescriptor.builder()
                        .id(new com.yubico.webauthn.data.ByteArray("cred-1".getBytes()))
                        .build();
        when(credentialRepositoryAdapter.getCredentialIdsForUsername("alice@test.com"))
                .thenReturn(java.util.Set.of(descriptor));

        Map<String, String> response = service.startAuthentication("alice@test.com");

        assertTrue(response.get("publicKey").contains("allowCredentials"));
        verify(challenges).save(any(WebAuthnChallenge.class));
    }

    @Test
    @DisplayName("adapter getUsernameForUserHandle succeeds even when multiple passkeys share a userHandle")
    void adapter_multiplePasskeysSharingUserHandle_returnsUsername() {
        WebAuthnCredentialRepository mockRepo = mock(WebAuthnCredentialRepository.class);
        com.example.expensetracker.domain.user.repository.UserRepository mockUsers =
                mock(com.example.expensetracker.domain.user.repository.UserRepository.class);
        WebAuthnCredential first = WebAuthnCredential.builder()
                .id(1L).user(testUser).credentialId("c1").userHandle("dXNlcg").publicKeyCose("pk1").build();
        WebAuthnCredential second = WebAuthnCredential.builder()
                .id(2L).user(testUser).credentialId("c2").userHandle("dXNlcg").publicKeyCose("pk2").build();
        when(mockRepo.findAllByUserHandle("dXNlcg")).thenReturn(List.of(first, second));

        WebAuthnCredentialRepositoryAdapter adapter = new WebAuthnCredentialRepositoryAdapter(mockRepo, mockUsers);
        var username = adapter.getUsernameForUserHandle(new com.yubico.webauthn.data.ByteArray("user".getBytes()));

        assertTrue(username.isPresent());
        assertEquals("alice@test.com", username.get());
    }

    @Test
    @DisplayName("listCredentials and deleteCredential support multi-passkey management")
    void listAndDeleteCredential_multiPasskeyManagement() {
        WebAuthnCredential first = WebAuthnCredential.builder()
                .id(1L).user(testUser).label("MacBook Touch ID").createdAt(java.time.LocalDateTime.now()).build();
        WebAuthnCredential second = WebAuthnCredential.builder()
                .id(2L).user(testUser).createdAt(java.time.LocalDateTime.now()).build();
        when(credentials.findByUserId(10L)).thenReturn(List.of(first, second));
        when(credentials.findByIdAndUserId(2L, 10L)).thenReturn(java.util.Optional.of(second));

        var listed = service.listCredentials(testUser);
        assertEquals(2, listed.size());
        assertEquals("MacBook Touch ID", listed.get(0).get("label"));
        assertEquals("Passkey #2", listed.get(1).get("label"));

        service.deleteCredential(testUser, 2L);
        verify(credentials).delete(second);
    }

    @Test
    @DisplayName("startRegistration omits platform-only lock-in and accepts multiple comma-separated origins")
    void startRegistration_crossPlatformAndMultiOrigin() {
        WebAuthnServiceImpl multiOriginService = new WebAuthnServiceImpl(
                challenges, credentials, jwtService, credentialRepositoryAdapter,
                "localhost", "https://cozy-narwhal-3099ad.netlify.app, http://localhost:8080");
        when(credentials.findByUserId(10L)).thenReturn(Collections.emptyList());

        Map<String, String> response = multiOriginService.startRegistration(testUser);

        assertFalse(response.get("publicKey").contains("\"authenticatorAttachment\":\"platform\""));
    }

    @Test
    @DisplayName("disableForUser: null user or null userId throws IllegalArgumentException")
    void disableForUser_nullUser_throwsException() {
        assertThrows(IllegalArgumentException.class, () -> service.disableForUser(null));
        User noId = new User();
        assertThrows(IllegalArgumentException.class, () -> service.disableForUser(noId));
    }
}
