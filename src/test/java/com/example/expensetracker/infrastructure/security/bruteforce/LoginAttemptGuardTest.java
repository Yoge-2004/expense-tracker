package com.example.expensetracker.infrastructure.security.bruteforce;


import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import static org.junit.jupiter.api.Assertions.*;

import com.example.expensetracker.infrastructure.exception.RateLimitExceededException;

class LoginAttemptGuardTest {

    /** Clock the test can move forward. */
    private static final class MutableClock extends Clock {
        private Instant now = Instant.parse("2026-10-23T10:00:00Z");

        void advance(Duration d) {
            now = now.plus(d);
        }

        @Override public java.time.ZoneId getZone() { return ZoneOffset.UTC; }
        @Override public Clock withZone(java.time.ZoneId zone) { return this; }
        @Override public Instant instant() { return now; }
    }

    private MutableClock clock;
    private LoginAttemptGuard guard;

    @BeforeEach
    void setUp() {
        clock = new MutableClock();
        guard = new LoginAttemptGuard(clock);
    }

    private void fail(LoginAttemptGuard target, String id, int times) {
        for (int i = 0; i < times; i++) {
            target.checkAllowed(id);
            target.recordFailure(id);
        }
    }

    private void fail(String id, int times) {
        fail(guard, id, times);
    }

    @Test
    void attemptsBelowTheLimitAreAllowed() {
        fail("jane@example.com", LoginAttemptGuard.MAX_FAILURES - 1);
        assertDoesNotThrow(() -> guard.checkAllowed("jane@example.com"));
    }

    @Test
    void accountIsBlockedAfterTooManyFailures() {
        fail("jane@example.com", LoginAttemptGuard.MAX_FAILURES);

        RateLimitExceededException ex = assertThrows(RateLimitExceededException.class,
                () -> guard.checkAllowed("jane@example.com"));
        assertTrue(ex.getMessage().contains("seconds"));
        assertEquals(LoginAttemptGuard.WINDOW.toSeconds(), ex.getRetryAfterSeconds());
    }

    @Test
    void identifierIsCaseAndUnicodeWhitespaceInsensitive() {
        fail("Jane@Example.com", LoginAttemptGuard.MAX_FAILURES);

        assertThrows(RateLimitExceededException.class, () -> guard.checkAllowed("  jane@example.com "));
        assertThrows(RateLimitExceededException.class, () -> guard.checkAllowed("\u00A0jane@example.com\u3000"));
    }

    @Test
    void otherAccountsAreUnaffected() {
        fail("jane@example.com", LoginAttemptGuard.MAX_FAILURES);

        assertDoesNotThrow(() -> guard.checkAllowed("john@example.com"));
    }

    @Test
    void successfulLoginClearsTheCounter() {
        fail("jane@example.com", LoginAttemptGuard.MAX_FAILURES - 1);
        guard.recordSuccess("jane@example.com");
        fail("jane@example.com", LoginAttemptGuard.MAX_FAILURES - 1);

        assertDoesNotThrow(() -> guard.checkAllowed("jane@example.com"));
    }

    @Test
    void blockEndsWhenTheWindowPasses() {
        fail("jane@example.com", LoginAttemptGuard.MAX_FAILURES);
        assertThrows(RateLimitExceededException.class, () -> guard.checkAllowed("jane@example.com"));

        clock.advance(LoginAttemptGuard.WINDOW.plusSeconds(1));

        assertDoesNotThrow(() -> guard.checkAllowed("jane@example.com"));
        guard.recordFailure("jane@example.com"); // starts a fresh window
        assertDoesNotThrow(() -> guard.checkAllowed("jane@example.com"));
    }

    @Test
    void blankIdentifiersAreIgnored() {
        assertDoesNotThrow(() -> {
            guard.checkAllowed(null);
            guard.recordFailure("  ");
            guard.recordFailure("\u00A0\u2003");
            guard.recordSuccess(null);
        });
    }

    @Test
    void boundaryStraddlingAttackStillEnforcesFullLockoutDuration() {
        // 1 failure at t=0:00, then 7 more at t=14:55 (5s before first window would expire)
        guard.recordFailure("victim@example.com");
        clock.advance(LoginAttemptGuard.WINDOW.minusSeconds(5));
        fail("victim@example.com", LoginAttemptGuard.MAX_FAILURES - 1);

        // Advance 10s past original windowStart + WINDOW: account MUST still be locked for full cooldown
        clock.advance(Duration.ofSeconds(10));
        RateLimitExceededException ex = assertThrows(RateLimitExceededException.class,
                () -> guard.checkAllowed("victim@example.com"));
        assertTrue(ex.getRetryAfterSeconds() >= LoginAttemptGuard.WINDOW.toSeconds() - 10);

        // Unlocks only after full lockoutDuration from the 8th failure
        clock.advance(LoginAttemptGuard.WINDOW);
        assertDoesNotThrow(() -> guard.checkAllowed("victim@example.com"));
    }

    @Test
    void mapFloodingWithOneFailureJunkDoesNotBypassVictimLockoutOrEvictExistingLocks() {
        LoginAttemptGuardProperties props = new LoginAttemptGuardProperties(
                3, Duration.ofMinutes(15), Duration.ofMinutes(15), 5, Duration.ofSeconds(30));
        InMemoryLoginAttemptStore store = new InMemoryLoginAttemptStore(props.maxTracked(), props.sweepInterval());
        LoginAttemptGuard smallGuard = new LoginAttemptGuard(props, store, clock);

        // Lock an existing account first
        fail(smallGuard, "locked@example.com", 3);
        assertThrows(RateLimitExceededException.class, () -> smallGuard.checkAllowed("locked@example.com"));

        // Flood remaining capacity (and beyond) with 1-failure junk identifiers
        for (int i = 0; i < 15; i++) {
            smallGuard.recordFailure("junk" + i + "@example.com");
        }

        // Existing lockout MUST survive junk flooding
        assertThrows(RateLimitExceededException.class, () -> smallGuard.checkAllowed("locked@example.com"));
        // Bounded memory invariant holds
        assertTrue(store.size() <= props.maxTracked());

        // Real victim NOT yet in the map MUST still be tracked and locked out (no fail-open bypass)
        fail(smallGuard, "victim@example.com", 3);
        assertThrows(RateLimitExceededException.class, () -> smallGuard.checkAllowed("victim@example.com"));
        assertTrue(store.size() <= props.maxTracked());
    }

    @Test
    void oversizedIdentifiersSharingPrefixDoNotCollide() {
        String sharedPrefix = "a".repeat(260);
        String idOne = sharedPrefix + "-user1@example.com";
        String idTwo = sharedPrefix + "-user2@example.com";

        fail(idOne, LoginAttemptGuard.MAX_FAILURES);

        assertThrows(RateLimitExceededException.class, () -> guard.checkAllowed(idOne));
        assertDoesNotThrow(() -> guard.checkAllowed(idTwo));
    }

    @Test
    void propertiesRecordRejectsInvalidValues() {
        assertThrows(IllegalArgumentException.class, () -> new LoginAttemptGuardProperties(
                0, Duration.ofMinutes(15), Duration.ofMinutes(15), 100, Duration.ofSeconds(30)));
        assertThrows(IllegalArgumentException.class, () -> new LoginAttemptGuardProperties(
                8, Duration.ZERO, Duration.ofMinutes(15), 100, Duration.ofSeconds(30)));
        assertThrows(IllegalArgumentException.class, () -> new LoginAttemptGuardProperties(
                8, Duration.ofMinutes(15), Duration.ofSeconds(-1), 100, Duration.ofSeconds(30)));
        assertThrows(IllegalArgumentException.class, () -> new LoginAttemptGuardProperties(
                8, Duration.ofMinutes(15), Duration.ofMinutes(15), 0, Duration.ofSeconds(30)));
    }

    private static MockHttpServletRequest from(String address) {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.setRemoteAddr(address);
        return request;
    }

    private void failFrom(String address, String id, int times) {
        MockHttpServletRequest request = from(address);
        for (int i = 0; i < times; i++) {
            guard.checkAllowed(id, request);
            guard.recordFailure(id, request);
        }
    }

    @Test
    void anAttackerOnlyLocksTheirOwnAddressOutOfTheAccount() {
        failFrom("203.0.113.9", "jane@example.com", LoginAttemptGuard.MAX_FAILURES);

        assertThrows(RateLimitExceededException.class,
                () -> guard.checkAllowed("jane@example.com", from("203.0.113.9")));
        // The real owner, on another address, can still sign in.
        assertDoesNotThrow(() -> guard.checkAllowed("jane@example.com", from("198.51.100.4")));
    }

    @Test
    void failuresSpreadAcrossAddressesStillLockTheWholeAccount() {
        // Each address stops at its own limit; only after ACCOUNT_FAILURE_MULTIPLIER addresses has failed the
        // maximum number of times does the account as a whole lock.
        int addresses = LoginAttemptGuard.ACCOUNT_FAILURE_MULTIPLIER;
        for (int i = 0; i < addresses - 1; i++) {
            failFrom("203.0.113." + (10 + i), "jane@example.com", LoginAttemptGuard.MAX_FAILURES);
        }
        assertDoesNotThrow(() -> guard.checkAllowed("jane@example.com", from("198.51.100.4")));

        failFrom("203.0.113." + (10 + addresses), "jane@example.com", LoginAttemptGuard.MAX_FAILURES);

        assertThrows(RateLimitExceededException.class,
                () -> guard.checkAllowed("jane@example.com", from("198.51.100.4")));
    }

    @Test
    void aSuccessfulSignInClearsTheClientAndAccountCounters() {
        failFrom("198.51.100.4", "jane@example.com", LoginAttemptGuard.MAX_FAILURES - 1);

        guard.recordSuccess("jane@example.com", from("198.51.100.4"));
        failFrom("198.51.100.4", "jane@example.com", LoginAttemptGuard.MAX_FAILURES - 1);

        assertDoesNotThrow(() -> guard.checkAllowed("jane@example.com", from("198.51.100.4")));
    }

    @Test
    void lockoutLiftsAfterTheCooldownForTheLockedAddress() {
        failFrom("203.0.113.9", "jane@example.com", LoginAttemptGuard.MAX_FAILURES);
        clock.advance(Duration.ofMinutes(16));

        assertDoesNotThrow(() -> guard.checkAllowed("jane@example.com", from("203.0.113.9")));
    }

    @Test
    void identifiersAreStillNormalisedAndMissingRequestsShareAnUnknownAddress() {
        for (int i = 0; i < LoginAttemptGuard.MAX_FAILURES; i++) {
            guard.recordFailure("  JANE@Example.com ", null);
        }

        assertThrows(RateLimitExceededException.class, () -> guard.checkAllowed("jane@example.com", null));
        assertDoesNotThrow(() -> guard.checkAllowed("jane@example.com", from("198.51.100.4")));
    }
}
