package com.example.expensetracker.infrastructure.security.oauth;


import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Jwks;
import io.jsonwebtoken.security.PublicJwk;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.security.authentication.BadCredentialsException;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpHeaders;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Date;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class GoogleIdTokenVerifierTest {

    private static final String WEB_CLIENT_ID = "web-client-123.apps.googleusercontent.com";
    private static final String MOBILE_CLIENT_ID = "mobile-client-456.apps.googleusercontent.com";
    private static final Instant NOW = Instant.parse("2026-12-20T07:00:00Z");

    private static KeyPair keyPair1;
    private static KeyPair keyPair2;
    private static String jwksJson1;
    private static String jwksJson2;

    @BeforeAll
    static void generateKeys() throws Exception {
        KeyPairGenerator gen = KeyPairGenerator.getInstance("RSA");
        gen.initialize(2048);
        keyPair1 = gen.generateKeyPair();
        keyPair2 = gen.generateKeyPair();

        jwksJson1 = serializeJwks("kid-1", keyPair1);
        jwksJson2 = serializeJwks("kid-2", keyPair2);
    }

    private static String serializeJwks(String kid, KeyPair pair) throws Exception {
        PublicJwk<?> jwk = Jwks.builder().key(pair.getPublic()).id(kid).build();
        return JsonMapper.builder().build().writeValueAsString(Map.of("keys", List.of(jwk)));
    }

    private static GoogleOAuthProperties props(String clientId, List<String> extraIds) {
        return new GoogleOAuthProperties(
                clientId,
                extraIds,
                URI.create("https://www.googleapis.com/oauth2/v3/certs"),
                Duration.ofSeconds(5),
                Duration.ofSeconds(5),
                Duration.ofHours(1),
                Duration.ofSeconds(30),
                Duration.ofSeconds(60)
        );
    }

    @SuppressWarnings("unchecked")
    private static HttpResponse<String> mockResponse(int status, String body, String cacheControl) {
        HttpResponse<String> resp = mock(HttpResponse.class);
        when(resp.statusCode()).thenReturn(status);
        when(resp.body()).thenReturn(body);
        Map<String, List<String>> headerMap = cacheControl != null
                ? Map.of("Cache-Control", List.of(cacheControl))
                : Map.of();
        when(resp.headers()).thenReturn(HttpHeaders.of(headerMap, (k, v) -> true));
        return resp;
    }

    private static String signToken(
            KeyPair pair,
            String kid,
            String iss,
            Object aud,
            String sub,
            String email,
            Object emailVerified,
            String name,
            String picture,
            Instant exp
    ) {
        var builder = Jwts.builder()
                .header().keyId(kid).and()
                .issuer(iss)
                .subject(sub)
                .issuedAt(Date.from(NOW.minusSeconds(30)))
                .claim("email", email)
                .claim("email_verified", emailVerified);
        if (aud instanceof String s) {
            builder.audience().add(s).and();
        } else if (aud instanceof List<?> list) {
            var audBuilder = builder.audience();
            for (Object item : list) {
                audBuilder.add(String.valueOf(item));
            }
            audBuilder.and();
        }
        if (name != null) {
            builder.claim("name", name);
        }
        if (picture != null) {
            builder.claim("picture", picture);
        }
        if (exp != null) {
            builder.expiration(Date.from(exp));
        }
        return builder.signWith(pair.getPrivate(), Jwts.SIG.RS256).compact();
    }

    @Test
    @SuppressWarnings("unchecked")
    void verifiesValidTokenLocallyAndCachesJwksAcrossCalls() throws Exception {
        HttpClient httpClient = mock(HttpClient.class);
        HttpResponse<String> jwksResp = mockResponse(200, jwksJson1, "public, max-age=3600");
        when(httpClient.send(any(HttpRequest.class), any(HttpResponse.BodyHandler.class)))
                .thenReturn(jwksResp);

        GoogleIdTokenVerifier verifier = new GoogleIdTokenVerifier(
                props(WEB_CLIENT_ID, List.of(MOBILE_CLIENT_ID)),
                httpClient,
                Clock.fixed(NOW, ZoneOffset.UTC)
        );

        String webToken = signToken(keyPair1, "kid-1", "https://accounts.google.com", WEB_CLIENT_ID,
                "google-sub-001", "  Jane.Doe@Gmail.com ", true, "Jane Doe",
                "https://lh3.googleusercontent.com/a/photo.jpg", NOW.plusSeconds(600));
        String mobileToken = signToken(keyPair1, "kid-1", "accounts.google.com", MOBILE_CLIENT_ID,
                "google-sub-002", "john@example.com", "true", "",
                "javascript:alert(1)", NOW.plusSeconds(600));

        GoogleIdTokenVerifier.VerifiedIdentity webId = verifier.verify(webToken);
        assertThat(webId.subject()).isEqualTo("google-sub-001");
        assertThat(webId.email()).isEqualTo("jane.doe@gmail.com");
        assertThat(webId.name()).isEqualTo("Jane Doe");
        assertThat(webId.picture()).isEqualTo("https://lh3.googleusercontent.com/a/photo.jpg");

        OAuthIdTokenVerifier.VerifiedOAuthIdentity mobileId = verifier.verifyIdToken(mobileToken);
        assertThat(verifier.providerId()).isEqualTo("google");
        assertThat(mobileId.subject()).isEqualTo("google-sub-002");
        assertThat(mobileId.email()).isEqualTo("john@example.com");
        assertThat(mobileId.name()).isEqualTo("john");
        assertThat(mobileId.picture()).isNull();

        verify(httpClient, times(1)).send(any(HttpRequest.class), any(HttpResponse.BodyHandler.class));
    }

    @Test
    @SuppressWarnings("unchecked")
    void refreshesJwksOnKeyRotationAfterCooldown() throws Exception {
        HttpClient httpClient = mock(HttpClient.class);
        HttpResponse<String> resp1 = mockResponse(200, jwksJson1, "max-age=3600");
        HttpResponse<String> resp2 = mockResponse(200, jwksJson2, "max-age=3600");
        when(httpClient.send(any(HttpRequest.class), any(HttpResponse.BodyHandler.class)))
                .thenReturn(resp1)
                .thenReturn(resp2);

        AtomicReference<Instant> currentInstant = new AtomicReference<>(NOW);
        Clock mutableClock = new Clock() {
            @Override public ZoneOffset getZone() { return ZoneOffset.UTC; }
            @Override public Clock withZone(java.time.ZoneId zone) { return this; }
            @Override public Instant instant() { return currentInstant.get(); }
        };

        GoogleIdTokenVerifier verifier = new GoogleIdTokenVerifier(
                props(WEB_CLIENT_ID, List.of()), httpClient, mutableClock);

        String token1 = signToken(keyPair1, "kid-1", "https://accounts.google.com", WEB_CLIENT_ID,
                "sub-1", "a@example.com", true, "A", null, NOW.plusSeconds(600));
        assertThat(verifier.verify(token1).email()).isEqualTo("a@example.com");

        currentInstant.set(NOW.plusSeconds(45));
        String token2 = signToken(keyPair2, "kid-2", "https://accounts.google.com", WEB_CLIENT_ID,
                "sub-2", "b@example.com", true, "B", null, NOW.plusSeconds(600));
        assertThat(verifier.verify(token2).email()).isEqualTo("b@example.com");

        verify(httpClient, times(2)).send(any(HttpRequest.class), any(HttpResponse.BodyHandler.class));
    }

    @Test
    void rejectsBlankTokenAndUnconfiguredClientIdWithoutLeakingEnvVar() {
        HttpClient httpClient = mock(HttpClient.class);
        GoogleIdTokenVerifier verifier = new GoogleIdTokenVerifier(
                props("", List.of()), httpClient, Clock.fixed(NOW, ZoneOffset.UTC));

        assertThatThrownBy(() -> verifier.verify("   "))
                .isInstanceOf(BadCredentialsException.class)
                .hasMessageContaining("no credential supplied");

        assertThatThrownBy(() -> verifier.verify("some.jwt.token"))
                .isInstanceOf(BadCredentialsException.class)
                .hasMessage("Google sign-in is not available.")
                .hasMessageNotContaining("GOOGLE_OAUTH_CLIENT_ID");
    }

    @Test
    @SuppressWarnings("unchecked")
    void rejectsInvalidIssuerAudienceUnverifiedEmailAndExpiredToken() throws Exception {
        HttpClient httpClient = mock(HttpClient.class);
        HttpResponse<String> jwksResp = mockResponse(200, jwksJson1, "max-age=3600");
        when(httpClient.send(any(HttpRequest.class), any(HttpResponse.BodyHandler.class)))
                .thenReturn(jwksResp);

        GoogleIdTokenVerifier verifier = new GoogleIdTokenVerifier(
                props(WEB_CLIENT_ID, List.of()), httpClient, Clock.fixed(NOW, ZoneOffset.UTC));

        String badIssuer = signToken(keyPair1, "kid-1", "https://evil.example.com", WEB_CLIENT_ID,
                "sub-1", "a@example.com", true, "A", null, NOW.plusSeconds(600));
        assertThatThrownBy(() -> verifier.verify(badIssuer))
                .isInstanceOf(BadCredentialsException.class)
                .hasMessageContaining("invalid token issuer");

        String badAudience = signToken(keyPair1, "kid-1", "https://accounts.google.com", "other-client",
                "sub-1", "a@example.com", true, "A", null, NOW.plusSeconds(600));
        assertThatThrownBy(() -> verifier.verify(badAudience))
                .isInstanceOf(BadCredentialsException.class)
                .hasMessageContaining("not issued for this application");

        String unverifiedEmail = signToken(keyPair1, "kid-1", "https://accounts.google.com", WEB_CLIENT_ID,
                "sub-1", "a@example.com", false, "A", null, NOW.plusSeconds(600));
        assertThatThrownBy(() -> verifier.verify(unverifiedEmail))
                .isInstanceOf(BadCredentialsException.class)
                .hasMessageContaining("email not verified");

        String expiredToken = signToken(keyPair1, "kid-1", "https://accounts.google.com", WEB_CLIENT_ID,
                "sub-1", "a@example.com", true, "A", null, NOW.minusSeconds(120));
        assertThatThrownBy(() -> verifier.verify(expiredToken))
                .isInstanceOf(BadCredentialsException.class)
                .hasMessageContaining("could not be verified");
    }

    @Test
    @SuppressWarnings("unchecked")
    void retriesOnceOnTransientIoExceptionWhenFetchingJwks() throws Exception {
        HttpClient httpClient = mock(HttpClient.class);
        HttpResponse<String> jwksResp = mockResponse(200, jwksJson1, "max-age=3600");
        when(httpClient.send(any(HttpRequest.class), any(HttpResponse.BodyHandler.class)))
                .thenThrow(new IOException("temporary reset"))
                .thenReturn(jwksResp);

        GoogleIdTokenVerifier verifier = new GoogleIdTokenVerifier(
                props(WEB_CLIENT_ID, List.of()), httpClient, Clock.fixed(NOW, ZoneOffset.UTC));

        String token = signToken(keyPair1, "kid-1", "https://accounts.google.com", WEB_CLIENT_ID,
                "sub-1", "retry@example.com", true, "Retry User", null, NOW.plusSeconds(600));
        assertThat(verifier.verify(token).email()).isEqualTo("retry@example.com");
        verify(httpClient, times(2)).send(any(HttpRequest.class), any(HttpResponse.BodyHandler.class));
    }
}
