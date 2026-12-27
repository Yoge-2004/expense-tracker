package com.example.expensetracker.infrastructure.security.bruteforce;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.example.expensetracker.infrastructure.security.bruteforce.LoginAttemptStore.AttemptState;
import java.time.Duration;
import java.time.Instant;
import java.util.Optional;
import org.junit.jupiter.api.Test;

/**
 * Unit tests for {@link InMemoryLoginAttemptStore} covering lockout thresholds,
 * window expiration, capacity eviction priority, and sweep coalescing.
 */
class InMemoryLoginAttemptStoreTest {

    private static final Instant T0 = Instant.parse("2026-01-01T00:00:00Z");
    private static final Duration WINDOW = Duration.ofMinutes(5);
    private static final Duration LOCKOUT = Duration.ofMinutes(15);

    @Test
    void rejectsNonPositiveMaxTracked() {
        assertThrows(IllegalArgumentException.class, () -> new InMemoryLoginAttemptStore(0, Duration.ofSeconds(10)));
        assertThrows(IllegalArgumentException.class, () -> new InMemoryLoginAttemptStore(-1, null));
    }

    @Test
    void locksAtExactThresholdWithoutExtendingExistingLockout() {
        InMemoryLoginAttemptStore store = new InMemoryLoginAttemptStore(10, Duration.ofSeconds(30));

        assertEquals(Optional.empty(), store.findLockedUntil("user@example.com", T0, WINDOW));

        AttemptState first = store.recordFailure("user@example.com", T0, 2, WINDOW, LOCKOUT);
        assertEquals(1, first.failures());
        assertNull(first.lockedUntil());

        AttemptState second = store.recordFailure("user@example.com", T0.plusSeconds(10), 2, WINDOW, LOCKOUT);
        assertEquals(2, second.failures());
        Instant expectedLock = T0.plusSeconds(10).plus(LOCKOUT);
        assertEquals(expectedLock, second.lockedUntil());
        assertEquals(Optional.of(expectedLock), store.findLockedUntil("user@example.com", T0.plusSeconds(20), WINDOW));

        AttemptState third = store.recordFailure("user@example.com", T0.plusSeconds(30), 2, WINDOW, LOCKOUT);
        assertEquals(3, third.failures());
        assertEquals(expectedLock, third.lockedUntil());

        store.clear("user@example.com");
        assertEquals(0, store.size());
        assertEquals(Optional.empty(), store.findLockedUntil("user@example.com", T0.plusSeconds(40), WINDOW));
    }

    @Test
    void singleFailureThresholdLocksImmediatelyAndExpiresAfterWindow() {
        InMemoryLoginAttemptStore store = new InMemoryLoginAttemptStore(10, Duration.ofSeconds(-5));

        AttemptState locked = store.recordFailure("solo", T0, 1, WINDOW, LOCKOUT);
        assertEquals(T0.plus(LOCKOUT), locked.lockedUntil());
        assertTrue(store.findLockedUntil("solo", T0.plusSeconds(1), WINDOW).isPresent());

        Instant afterWindow = T0.plus(LOCKOUT).plusSeconds(1);
        assertFalse(store.findLockedUntil("solo", afterWindow, WINDOW).isPresent());
        assertEquals(0, store.size());
    }

    @Test
    void evictsUnlockedBeforeActiveLockoutsWhenAtCapacity() {
        InMemoryLoginAttemptStore store = new InMemoryLoginAttemptStore(2, Duration.ofMinutes(10));

        // Key A is locked; Key B is unlocked with 1 failure.
        store.recordFailure("locked-a", T0, 1, WINDOW, LOCKOUT);
        store.recordFailure("unlocked-b", T0.plusSeconds(1), 5, WINDOW, LOCKOUT);
        assertEquals(2, store.size());

        // Adding Key C must evict unlocked-b, preserving locked-a.
        store.recordFailure("incoming-c", T0.plusSeconds(2), 5, WINDOW, LOCKOUT);
        assertEquals(2, store.size());
        assertTrue(store.findLockedUntil("locked-a", T0.plusSeconds(3), WINDOW).isPresent());
    }
}
