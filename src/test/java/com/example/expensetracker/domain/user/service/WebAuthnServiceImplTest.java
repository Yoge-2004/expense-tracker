package com.example.expensetracker.domain.user.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.model.WebAuthnChallenge;
import com.example.expensetracker.domain.user.model.WebAuthnCredential;
import com.example.expensetracker.domain.user.repository.UserRepository;
import com.example.expensetracker.domain.user.repository.WebAuthnChallengeRepository;
import com.example.expensetracker.domain.user.repository.WebAuthnCredentialRepository;
import com.example.expensetracker.domain.user.security.WebAuthnCredentialRepositoryAdapter;
import com.example.expensetracker.domain.user.service.webauthn.WebAuthnServiceImpl;
import com.example.expensetracker.infrastructure.security.jwt.JwtService;
import com.yubico.webauthn.data.ByteArray;
import com.yubico.webauthn.data.PublicKeyCredentialDescriptor;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.stream.IntStream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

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
    @DisplayName("isWebAuthnEnabled uses lightweight existsByUserId check")
    void isWebAuthnEnabled_hasCredentials_returnsTrue() {
        when(credentials.existsByUserId(10L)).thenReturn(true);
        assertTrue(service.isWebAuthnEnabled(testUser));
        verify(credentials, never()).findByUserId(10L);
    }

    @Test
    @DisplayName("isWebAuthnEnabled returns false when user has no registered credentials")
    void isWebAuthnEnabled_noCredentials_returnsFalse() {
        when(credentials.existsByUserId(10L)).thenReturn(false);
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
    @DisplayName("startRegistration rejects users who already reached the 20-passkey cap")
    void startRegistration_rejectsWhenPasskeyCapReached() {
        List<WebAuthnCredential> maxCreds = IntStream.range(0, 20)
                .mapToObj(i -> WebAuthnCredential.builder().id((long) i).build())
                .toList();
        when(credentials.findByUserId(10L)).thenReturn(maxCreds);

        ResponseStatusException ex = assertThrows(ResponseStatusException.class,
                () -> service.startRegistration(testUser));

        assertEquals(HttpStatus.BAD_REQUEST, ex.getStatusCode());
        verify(challenges, never()).save(any());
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
    @DisplayName("finishRegistration: null, blank, or oversized inputs throw IllegalArgumentException before DB lookup")
    void finishRegistration_invalidArgs_throwsException() {
        assertThrows(IllegalArgumentException.class, () -> service.finishRegistration(null, "tx1", "{}"));
        User noId = new User();
        assertThrows(IllegalArgumentException.class, () -> service.finishRegistration(noId, "tx1", "{}"));
        assertThrows(IllegalArgumentException.class, () -> service.finishRegistration(testUser, null, "{}"));
        assertThrows(IllegalArgumentException.class, () -> service.finishRegistration(testUser, "   ", "{}"));
        assertThrows(IllegalArgumentException.class, () -> service.finishRegistration(testUser, "tx1", null));
        assertThrows(IllegalArgumentException.class, () -> service.finishRegistration(testUser, "tx1", "   "));
        assertThrows(IllegalArgumentException.class,
                () -> service.finishRegistration(testUser, "x".repeat(65), "{}"));
        assertThrows(IllegalArgumentException.class,
                () -> service.finishRegistration(testUser, "tx1", "a".repeat(65_537)));
        verifyNoInteractions(challenges);
    }

    @Test
    @DisplayName("finishRegistration ownership mismatch throws 403 WITHOUT deleting the victim's challenge")
    void finishRegistration_ownershipMismatch_preservesVictimChallenge() {
        WebAuthnChallenge victimChallenge = new WebAuthnChallenge();
        victimChallenge.setId("victim-tx");
        victimChallenge.setUserId(99L);
        victimChallenge.setCeremony("registration");
        victimChallenge.setExpiresAt(LocalDateTime.now(ZoneOffset.UTC).plusMinutes(5));
        when(challenges.findByIdAndCeremony("victim-tx", "registration"))
                .thenReturn(Optional.of(victimChallenge));

        ResponseStatusException ex = assertThrows(ResponseStatusException.class,
                () -> service.finishRegistration(testUser, "victim-tx", "{}"));

        assertEquals(HttpStatus.FORBIDDEN, ex.getStatusCode());
        verify(challenges, never()).deleteById("victim-tx");
    }

    @Test
    @DisplayName("finishAuthentication: blank or oversized inputs throw IllegalArgumentException")
    void finishAuthentication_invalidArgs_throwsException() {
        assertThrows(IllegalArgumentException.class, () -> service.finishAuthentication(null, "{}"));
        assertThrows(IllegalArgumentException.class, () -> service.finishAuthentication("   ", "{}"));
        assertThrows(IllegalArgumentException.class, () -> service.finishAuthentication("tx1", null));
        assertThrows(IllegalArgumentException.class, () -> service.finishAuthentication("tx1", "   "));
        assertThrows(IllegalArgumentException.class,
                () -> service.finishAuthentication("x".repeat(65), "{}"));
        assertThrows(IllegalArgumentException.class,
                () -> service.finishAuthentication("tx1", "a".repeat(65_537)));
    }

    @Test
    @DisplayName("startAuthentication with identifier returns targeted allowCredentials when user has passkeys")
    void startAuthentication_withIdentifier_includesAllowCredentials() {
        PublicKeyCredentialDescriptor descriptor = PublicKeyCredentialDescriptor.builder()
                .id(new ByteArray("cred-1".getBytes()))
                .build();
        when(credentialRepositoryAdapter.getCredentialIdsForUsername("alice@test.com"))
                .thenReturn(Set.of(descriptor));

        Map<String, String> response = service.startAuthentication("alice@test.com");

        assertTrue(response.get("publicKey").contains("allowCredentials"));
        verify(challenges).save(any(WebAuthnChallenge.class));
    }

    @Test
    @DisplayName("adapter getUsernameForUserHandle succeeds even when multiple passkeys share a userHandle")
    void adapter_multiplePasskeysSharingUserHandle_returnsUsername() {
        WebAuthnCredentialRepository mockRepo = mock(WebAuthnCredentialRepository.class);
        UserRepository mockUsers = mock(UserRepository.class);
        WebAuthnCredential first = WebAuthnCredential.builder()
                .id(1L).user(testUser).credentialId("c1").userHandle("dXNlcg").publicKeyCose("pk1").build();
        WebAuthnCredential second = WebAuthnCredential.builder()
                .id(2L).user(testUser).credentialId("c2").userHandle("dXNlcg").publicKeyCose("pk2").build();
        when(mockRepo.findAllByUserHandle("dXNlcg")).thenReturn(List.of(first, second));

        WebAuthnCredentialRepositoryAdapter adapter = new WebAuthnCredentialRepositoryAdapter(mockRepo, mockUsers);
        var username = adapter.getUsernameForUserHandle(new ByteArray("user".getBytes()));

        assertTrue(username.isPresent());
        assertEquals("alice@test.com", username.get());
    }

    @Test
    @DisplayName("listCredentials and deleteCredential support multi-passkey management")
    void listAndDeleteCredential_multiPasskeyManagement() {
        WebAuthnCredential first = WebAuthnCredential.builder()
                .id(1L).user(testUser).label("MacBook Touch ID").createdAt(LocalDateTime.now()).build();
        WebAuthnCredential second = WebAuthnCredential.builder()
                .id(2L).user(testUser).createdAt(LocalDateTime.now()).build();
        when(credentials.findByUserId(10L)).thenReturn(List.of(first, second));
        when(credentials.findByIdAndUserId(2L, 10L)).thenReturn(Optional.of(second));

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
                "localhost", "https://cozy-narwhal-3099ad.netlify.app/, http://localhost:8080");
        when(credentials.findByUserId(10L)).thenReturn(Collections.emptyList());

        Map<String, String> response = multiOriginService.startRegistration(testUser);

        assertFalse(response.get("publicKey").contains("\"authenticatorAttachment\":\"platform\""));
    }

    @Test
    @DisplayName("sanitizeLabel strips control characters and caps length at 120")
    void sanitizeLabelStripsControlCharsAndCapsLength() {
        assertEquals("My MacBook", WebAuthnServiceImpl.sanitizeLabel("  My \r\n\tMacBook  ", 1));
        assertEquals("Passkey #3", WebAuthnServiceImpl.sanitizeLabel("\r\n\t", 3));
        assertEquals(120, WebAuthnServiceImpl.sanitizeLabel("A".repeat(200), 1).length());
    }

    @Test
    @DisplayName("Injected UTC Clock deterministically sets challenge expiry")
    @SuppressWarnings("unchecked")
    void injectedUtcClockControlsChallengeExpiry() {
        Instant fixed = Instant.parse("2026-12-20T15:00:00Z");
        Clock fixedClock = Clock.fixed(fixed, ZoneOffset.UTC);
        ObjectProvider<Clock> clockProvider = mock(ObjectProvider.class);
        when(clockProvider.getIfAvailable(any())).thenReturn(fixedClock);

        WebAuthnServiceImpl clockedService = new WebAuthnServiceImpl(
                challenges, credentials, jwtService, credentialRepositoryAdapter,
                "localhost", "http://localhost:8080", clockProvider);
        when(credentials.findByUserId(10L)).thenReturn(Collections.emptyList());

        clockedService.startRegistration(testUser);

        ArgumentCaptor<WebAuthnChallenge> captor = ArgumentCaptor.forClass(WebAuthnChallenge.class);
        verify(challenges).save(captor.capture());
        assertEquals(LocalDateTime.ofInstant(fixed, ZoneOffset.UTC).plusMinutes(5),
                captor.getValue().getExpiresAt());
    }

    @Test
    @DisplayName("disableForUser: null user or null userId throws IllegalArgumentException")
    void disableForUser_nullUser_throwsException() {
        assertThrows(IllegalArgumentException.class, () -> service.disableForUser(null));
        User noId = new User();
        assertThrows(IllegalArgumentException.class, () -> service.disableForUser(noId));
    }
}
