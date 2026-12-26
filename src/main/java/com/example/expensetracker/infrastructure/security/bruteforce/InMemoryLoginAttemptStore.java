package com.example.expensetracker.infrastructure.security.bruteforce;

import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicReference;

/**
 * Bounded, thread-safe in-memory {@link LoginAttemptStore} backed by {@link ConcurrentHashMap}.
 *
 * <p>Protects against map-flooding lockout bypasses and {@code O(N)} sweep storms by coalescing
 * expired-entry sweeps to at most once per {@code sweepInterval} and evicting low-priority
 * unlocked entries before accepting a new key when at capacity, rather than failing open.
 *
 * @author Yogeshwaran
 */
public class InMemoryLoginAttemptStore implements LoginAttemptStore {

    private final int maxTracked;
    private final Duration sweepInterval;
    private final ConcurrentHashMap<String, AttemptState> attempts = new ConcurrentHashMap<>();
    private final AtomicReference<Instant> lastSweepAt = new AtomicReference<>(Instant.EPOCH);

    /**
     * Creates a bounded in-memory login attempt store.
     *
     * @param maxTracked    maximum number of distinct account keys held simultaneously
     * @param sweepInterval minimum interval between full expired-entry sweeps
     */
    public InMemoryLoginAttemptStore(int maxTracked, Duration sweepInterval) {
        if (maxTracked <= 0) {
            throw new IllegalArgumentException("maxTracked must be > 0");
        }
        this.maxTracked = maxTracked;
        this.sweepInterval = sweepInterval != null && !sweepInterval.isNegative()
                ? sweepInterval
                : Duration.ofSeconds(30);
    }

    @Override
    public Optional<Instant> findLockedUntil(String key, Instant now, Duration window) {
        AttemptState state = attempts.get(key);
        if (state == null) {
            return Optional.empty();
        }
        if (state.isExpiredAt(now, window)) {
            attempts.remove(key, state);
            return Optional.empty();
        }
        return state.isLockedAt(now) ? Optional.of(state.lockedUntil()) : Optional.empty();
    }

    @Override
    public AttemptState recordFailure(
            String key,
            Instant now,
            int maxFailures,
            Duration window,
            Duration lockoutDuration) {
        ensureCapacity(key, now, window);
        return attempts.compute(key, (_, existing) -> {
            if (existing == null || existing.isExpiredAt(now, window)) {
                Instant lockedUntil = maxFailures <= 1 ? now.plus(lockoutDuration) : null;
                return new AttemptState(1, now, lockedUntil);
            }
            int nextFailures = existing.failures() < Integer.MAX_VALUE
                    ? existing.failures() + 1
                    : Integer.MAX_VALUE;
            if (existing.isLockedAt(now)) {
                return new AttemptState(nextFailures, existing.windowStart(), existing.lockedUntil());
            }
            Instant lockedUntil = nextFailures >= maxFailures ? now.plus(lockoutDuration) : null;
            return new AttemptState(nextFailures, existing.windowStart(), lockedUntil);
        });
    }

    @Override
    public void clear(String key) {
        attempts.remove(key);
    }

    /**
     * Returns the current number of tracked keys in memory (package-private for testing).
     *
     * @return current map size
     */
    int size() {
        return attempts.size();
    }

    private void ensureCapacity(String incomingKey, Instant now, Duration window) {
        if (attempts.size() < maxTracked || attempts.containsKey(incomingKey)) {
            return;
        }
        maybeSweepExpired(now, window);
        if (attempts.size() >= maxTracked) {
            evictLowestPriority(now, window);
        }
    }

    private void maybeSweepExpired(Instant now, Duration window) {
        Instant previous = lastSweepAt.get();
        if (!now.isBefore(previous.plus(sweepInterval)) && lastSweepAt.compareAndSet(previous, now)) {
            attempts.entrySet().removeIf(entry -> entry.getValue().isExpiredAt(now, window));
        }
    }

    /**
     * Evicts a single entry to free a slot while preserving active lockouts whenever possible.
     * Fast-paths immediately on the first expired or 1-failure unlocked entry so map-flooding
     * attacks remain O(1) amortized instead of triggering O(N) full-table scans.
     */
    private void evictLowestPriority(Instant now, Duration window) {
        Map.Entry<String, AttemptState> bestUnlocked = null;
        Map.Entry<String, AttemptState> soonestLocked = null;

        for (Map.Entry<String, AttemptState> entry : attempts.entrySet()) {
            AttemptState state = entry.getValue();
            if (state.isExpiredAt(now, window)) {
                if (attempts.remove(entry.getKey(), state)) {
                    return;
                }
                continue;
            }
            if (!state.isLockedAt(now)) {
                if (state.failures() <= 1 && attempts.remove(entry.getKey(), state)) {
                    return;
                }
                if (bestUnlocked == null
                        || state.failures() < bestUnlocked.getValue().failures()
                        || (state.failures() == bestUnlocked.getValue().failures()
                                && state.windowStart().isBefore(bestUnlocked.getValue().windowStart()))) {
                    bestUnlocked = entry;
                }
            } else if (soonestLocked == null
                    || state.lockedUntil().isBefore(soonestLocked.getValue().lockedUntil())) {
                soonestLocked = entry;
            }
        }

        Map.Entry<String, AttemptState> victim = bestUnlocked != null ? bestUnlocked : soonestLocked;
        if (victim != null) {
            attempts.remove(victim.getKey(), victim.getValue());
        }
    }
}
