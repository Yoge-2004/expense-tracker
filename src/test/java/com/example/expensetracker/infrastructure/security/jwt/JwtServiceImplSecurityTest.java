package com.example.expensetracker.infrastructure.security.jwt;


import io.jsonwebtoken.ExpiredJwtException;
import io.jsonwebtoken.JwtException;
import io.jsonwebtoken.security.SignatureException;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.springframework.security.core.userdetails.User;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.test.util.ReflectionTestUtils;
import com.example.expensetracker.domain.user.security.CustomUserDetails;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.Arrays;
import java.util.Base64;
import java.util.List;
import static org.junit.jupiter.api.Assertions.*;




/**
 * Security-focused, boundary-level tests for {@link JwtServiceImpl}, complementing
 * {@link JwtServiceImplTest} (which covers the happy paths and basic tamper/expiry).
 * This suite targets: the exact 31/32-byte key boundary, secret parsing rules
 * (Base64 vs plain text, whitespace), cross-key rejection, unsigned ("alg":"none")
 * tokens, every UserDetails status flag, and exact round-tripping of unusual
 * characters in the subject.
 */
class JwtServiceImplSecurityTest {

    private static final long ONE_HOUR = 3_600_000L;

    private static String b64(int byteCount) {
        byte[] key = new byte[byteCount];
        Arrays.fill(key, (byte) 'A');
        return Base64.getEncoder().encodeToString(key);
    }

    private static JwtServiceImpl service(String secret, long expirationMs) {
        JwtServiceImpl s = new JwtServiceImpl();
        ReflectionTestUtils.setField(s, "secretKey", secret);
        ReflectionTestUtils.setField(s, "jwtExpiration", expirationMs);
        s.init();
        return s;
    }

    /** Builds a service whose issuance AND validation both run on a fixed clock at {@code now}. */
    private static JwtServiceImpl serviceAt(String secret, long expirationMs, Instant now) {
        JwtServiceImpl s = new JwtServiceImpl(Clock.fixed(now, ZoneOffset.UTC), null, List.of());
        ReflectionTestUtils.setField(s, "secretKey", secret);
        ReflectionTestUtils.setField(s, "jwtExpiration", expirationMs);
        s.init();
        return s;
    }

    private static String urlB64(String json) {
        return Base64.getUrlEncoder().withoutPadding().encodeToString(json.getBytes(StandardCharsets.UTF_8));
    }

    private static UserDetails user(String email, boolean enabled, boolean nonExpired,
                                    boolean credsNonExpired, boolean nonLocked) {
        return new User(email, "pw", enabled, nonExpired, credsNonExpired, nonLocked, List.of());
    }

    @Nested
    @DisplayName("secret handling at init()")
    class SecretHandling {

        @Test
        @DisplayName("exactly 32 bytes (the minimum for HS256) is accepted")
        void exactly32BytesAccepted() {
            assertDoesNotThrow(() -> service(b64(32), ONE_HOUR));
        }

        @Test
        @DisplayName("31 bytes is rejected, and the message reports the exact length")
        void oneByteShortRejected() {
            JwtServiceImpl s = new JwtServiceImpl();
            ReflectionTestUtils.setField(s, "secretKey", b64(31));
            ReflectionTestUtils.setField(s, "jwtExpiration", ONE_HOUR);
            IllegalStateException ex = assertThrows(IllegalStateException.class, s::init);
            assertTrue(ex.getMessage().contains("Current length: 31 bytes"), ex.getMessage());
        }

        @Test
        @DisplayName("null and empty-string secrets are both rejected (not just whitespace)")
        void nullAndEmptyRejected() {
            for (String bad : new String[]{null, ""}) {
                JwtServiceImpl s = new JwtServiceImpl();
                ReflectionTestUtils.setField(s, "secretKey", bad);
                ReflectionTestUtils.setField(s, "jwtExpiration", ONE_HOUR);
                assertThrows(IllegalStateException.class, s::init, "secret=" + bad);
            }
        }

        @Test
        @DisplayName("a plain-text secret containing non-Base64 characters falls back to raw UTF-8 bytes")
        void plainTextSecretUsedAsUtf8() {
            // Long enough that the resulting key is >= 32 bytes however the Base64
            // decoder treats the non-alphabet characters (spaces, commas, '&', '!').
            String plain = "this is a plain text secret, with spaces & punctuation! "
                    + "it is deliberately long so it clears the 32-byte minimum either way, "
                    + "1234567890 ABCDEFGHIJKLMNOPQRSTUVWXYZ abcdefghijklmnopqrstuvwxyz";
            JwtServiceImpl s = service(plain, ONE_HOUR);
            assertEquals("a@b.com", s.extractUsername(s.generateToken("a@b.com")));
        }

        @Test
        @DisplayName("surrounding whitespace on the secret is trimmed: both forms derive the same key")
        void whitespaceAroundSecretTrimmed() {
            String secret = b64(40);
            JwtServiceImpl padded = service("  " + secret + "\n", ONE_HOUR);
            JwtServiceImpl clean = service(secret, ONE_HOUR);
            assertEquals("a@b.com", clean.extractUsername(padded.generateToken("a@b.com")));
        }

        @Test
        @DisplayName("SHARP EDGE: a 32-char alphanumeric secret is valid Base64, so it decodes to 24 "
                + "bytes and is rejected even though its UTF-8 form would be 32 bytes. Fails closed "
                + "(no weak key is ever used) but is surprising — pinned so any change is deliberate.")
        void thirtyTwoCharAlphanumericSecretIsTreatedAsBase64() {
            String looksPlainButIsBase64 = "abcdefghijklmnopqrstuvwxyz012345";
            assertEquals(32, looksPlainButIsBase64.length());
            JwtServiceImpl s = new JwtServiceImpl();
            ReflectionTestUtils.setField(s, "secretKey", looksPlainButIsBase64);
            ReflectionTestUtils.setField(s, "jwtExpiration", ONE_HOUR);
            IllegalStateException ex = assertThrows(IllegalStateException.class, s::init);
            assertTrue(ex.getMessage().contains("Current length: 24 bytes"), ex.getMessage());
        }
    }

    @Nested
    @DisplayName("token verification")
    class Verification {

        @Test
        @DisplayName("a token signed with a different key is rejected with SignatureException")
        void tokenFromDifferentKeyRejected() {
            JwtServiceImpl a = service(b64(32), ONE_HOUR);
            JwtServiceImpl b = service(Base64.getEncoder().encodeToString(new byte[32]), ONE_HOUR);
            String token = a.generateToken("a@b.com");
            assertThrows(SignatureException.class, () -> b.extractUsername(token));
        }

        @Test
        @DisplayName("an unsigned token with \"alg\":\"none\" is rejected, never accepted as valid")
        void algNoneRejected() {
            JwtServiceImpl s = service(b64(32), ONE_HOUR);
            long exp = System.currentTimeMillis() / 1000 + 3600;
            String unsigned = urlB64("{\"alg\":\"none\",\"typ\":\"JWT\"}") + "."
                    + urlB64("{\"sub\":\"admin@evil.com\",\"exp\":" + exp + "}") + ".";
            assertThrows(JwtException.class, () -> s.extractUsername(unsigned));
        }

        @Test
        @DisplayName("a valid token with its signature stripped (header.payload.) is rejected")
        void strippedSignatureRejected() {
            JwtServiceImpl s = service(b64(32), ONE_HOUR);
            String token = s.generateToken("a@b.com");
            String stripped = token.substring(0, token.lastIndexOf('.') + 1);
            assertThrows(JwtException.class, () -> s.extractUsername(stripped));
        }

        @Test
        @DisplayName("a valid token with its signature segment removed entirely (header.payload) is rejected")
        void missingSignatureSegmentRejected() {
            JwtServiceImpl s = service(b64(32), ONE_HOUR);
            String token = s.generateToken("a@b.com");
            String twoParts = token.substring(0, token.lastIndexOf('.'));
            assertThrows(JwtException.class, () -> s.extractUsername(twoParts));
        }

        @Test
        @DisplayName("empty string is rejected (IllegalArgumentException from the parser, which the "
                + "auth filter also catches)")
        void emptyTokenRejected() {
            JwtServiceImpl s = service(b64(32), ONE_HOUR);
            assertThrows(RuntimeException.class, () -> s.extractUsername(""));
        }

        @Test
        @DisplayName("isTokenValid on an expired token THROWS ExpiredJwtException rather than returning "
                + "false: the parser enforces exp before isTokenExpired is ever consulted")
        void expiredTokenThrowsFromIsTokenValid() {
            JwtServiceImpl s = service(b64(32), -1_000L);
            String token = s.generateToken("a@b.com");
            assertThrows(ExpiredJwtException.class,
                    () -> s.isTokenValid(token, user("a@b.com", true, true, true, true)));
        }

        @Test
        @DisplayName("exp is evaluated against the injected Clock, not the system clock")
        void expiryUsesInjectedClock() {
            String secret = b64(32);
            Instant issued = Instant.parse("2020-01-01T00:00:00Z");
            JwtServiceImpl issuer = serviceAt(secret, ONE_HOUR, issued);
            String token = issuer.generateToken("a@b.com");
            // Would throw ExpiredJwtException if the parser consulted the (much later) system clock.
            assertEquals("a@b.com", issuer.extractUsername(token));

            JwtServiceImpl twoHoursLater = serviceAt(secret, ONE_HOUR, issued.plus(2, ChronoUnit.HOURS));
            assertThrows(ExpiredJwtException.class, () -> twoHoursLater.extractUsername(token));
        }
    }

    @Nested
    @DisplayName("isTokenValid — every UserDetails status flag")
    class StatusFlags {

        private final JwtServiceImpl s = service(b64(32), ONE_HOUR);
        private final String token = s.generateToken("a@b.com");

        @Test
        @DisplayName("all flags healthy -> true")
        void allHealthy() {
            assertTrue(s.isTokenValid(token, user("a@b.com", true, true, true, true)));
        }

        @Test
        @DisplayName("disabled -> false")
        void disabled() {
            assertFalse(s.isTokenValid(token, user("a@b.com", false, true, true, true)));
        }

        @Test
        @DisplayName("account expired -> false (this check was previously missing)")
        void accountExpired() {
            assertFalse(s.isTokenValid(token, user("a@b.com", true, false, true, true)));
        }

        @Test
        @DisplayName("credentials expired -> false")
        void credentialsExpired() {
            assertFalse(s.isTokenValid(token, user("a@b.com", true, true, false, true)));
        }

        @Test
        @DisplayName("locked -> false")
        void locked() {
            assertFalse(s.isTokenValid(token, user("a@b.com", true, true, true, false)));
        }

        @Test
        @DisplayName("username comparison is case-sensitive: A@B.com does not match a@b.com")
        void usernameCaseSensitive() {
            assertFalse(s.isTokenValid(token, user("A@B.com", true, true, true, true)));
        }

        @Test
        @DisplayName("a trailing space in the UserDetails username does not match")
        void usernameTrailingSpaceDoesNotMatch() {
            assertFalse(s.isTokenValid(token, user("a@b.com ", true, true, true, true)));
        }
    }

    @Nested
    @DisplayName("subject round-tripping")
    class SubjectRoundTrip {

        @Test
        @DisplayName("non-ASCII, plus-addressing and quote/backslash characters survive exactly")
        void unusualCharactersRoundTrip() {
            JwtServiceImpl s = service(b64(32), ONE_HOUR);
            String[] subjects = {
                    "u\u00fcser+tag@ex\u00e4mple.com",
                    "quote\"and\\backslash@x.com",
                    "\uD83C\uDF89@party.example",
                    "spaces in name@x.com",
            };
            for (String subject : subjects) {
                assertEquals(subject, s.extractUsername(s.generateToken(subject)), subject);
            }
        }

        @Test
        @DisplayName("a token issued in the past has iat <= now and exp = iat + configured duration (second precision)")
        void issuedAtAndExpiryRelationship() {
            JwtServiceImpl s = service(b64(32), ONE_HOUR);
            String token = s.generateToken("a@b.com");
            long expMs = s.extractExpiration(token).getTime();
            long iatMs = s.extractClaim(token, c -> c.getIssuedAt()).getTime();
            assertTrue(iatMs <= System.currentTimeMillis());
            assertEquals(ONE_HOUR / 1000, (expMs - iatMs) / 1000);
        }
    }

    @Nested
    @DisplayName("session revocation (tokensValidAfter)")
    class SessionRevocation {

        private UserDetails account(String email, java.time.Instant cutoff) {
            com.example.expensetracker.domain.user.model.User entity =
                    new com.example.expensetracker.domain.user.model.User();
            entity.setEmail(email);
            entity.setEnabled(true);
            entity.setTokensValidAfter(cutoff);
            return new CustomUserDetails(entity);
        }

        @Test
        @DisplayName("a user who never revoked sessions keeps working tokens")
        void noCutoffMeansValid() {
            JwtServiceImpl s = service(b64(32), ONE_HOUR);
            String token = s.generateToken("a@b.com");
            assertTrue(s.isTokenValid(token, account("a@b.com", null)));
        }

        @Test
        @DisplayName("a token issued before the cut-off is rejected")
        void tokenBeforeCutoffRejected() {
            JwtServiceImpl s = service(b64(32), ONE_HOUR);
            String token = s.generateToken("a@b.com");
            java.time.Instant later = java.time.Instant.now().plusSeconds(3600);
            assertFalse(s.isTokenValid(token, account("a@b.com", later)));
        }

        @Test
        @DisplayName("a token issued after the cut-off is accepted")
        void tokenAfterCutoffAccepted() {
            JwtServiceImpl s = service(b64(32), ONE_HOUR);
            String token = s.generateToken("a@b.com");
            java.time.Instant earlier = java.time.Instant.now().minusSeconds(3600);
            assertTrue(s.isTokenValid(token, account("a@b.com", earlier)));
        }

        @Test
        @DisplayName("a token issued in the same second as the cut-off is accepted (second precision)")
        void sameSecondAccepted() {
            JwtServiceImpl s = service(b64(32), ONE_HOUR);
            String token = s.generateToken("a@b.com");
            java.time.Instant issuedAt = s.extractClaim(token, c -> c.getIssuedAt()).toInstant();
            assertTrue(s.isTokenValid(token, account("a@b.com", issuedAt.plusMillis(500))));
        }

        private UserDetails accountWithId(Long id, String email) {
            com.example.expensetracker.domain.user.model.User entity =
                    new com.example.expensetracker.domain.user.model.User();
            entity.setId(id);
            entity.setEmail(email);
            entity.setEnabled(true);
            return new CustomUserDetails(entity);
        }

        @Test
        @DisplayName("a token bound to a deleted account's uid is rejected for a re-registered account sharing the same email")
        void deletedAccountEmailReuseRejectedByUid() {
            JwtServiceImpl s = service(b64(32), ONE_HOUR);
            String oldToken = s.generateToken(10L, "reused@example.com");
            assertTrue(s.isTokenValid(oldToken, accountWithId(10L, "reused@example.com")));
            assertFalse(s.isTokenValid(oldToken, accountWithId(11L, "reused@example.com")));
        }

        @Test
        @DisplayName("a legacy uid-less token issued BEFORE the uid-binding cutoff stays valid until it expires")
        void legacyUidlessTokenBeforeCutoffRemainsValid() {
            Instant beforeCutoff = JwtServiceImpl.UID_BINDING_CUTOFF.minus(6, ChronoUnit.DAYS);
            JwtServiceImpl s = serviceAt(b64(32), ONE_HOUR, beforeCutoff);
            String legacyToken = s.generateToken("legacy@example.com");
            assertTrue(s.isTokenValid(legacyToken, accountWithId(42L, "legacy@example.com")));
        }

        @Test
        @DisplayName("a uid-less token issued AFTER the uid-binding cutoff is rejected for an account with an ID")
        void uidlessTokenAfterCutoffRejected() {
            Instant afterCutoff = JwtServiceImpl.UID_BINDING_CUTOFF.plus(1, ChronoUnit.MINUTES);
            JwtServiceImpl s = serviceAt(b64(32), ONE_HOUR, afterCutoff);
            String uidless = s.generateToken("reused@example.com");
            assertFalse(s.isTokenValid(uidless, accountWithId(11L, "reused@example.com")));
            // The same instant, but uid-bound, is accepted: the rejection is about the missing claim.
            assertTrue(s.isTokenValid(s.generateToken(11L, "reused@example.com"),
                    accountWithId(11L, "reused@example.com")));
        }
    }
}
