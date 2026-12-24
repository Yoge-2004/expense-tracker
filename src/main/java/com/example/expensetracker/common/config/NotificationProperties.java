package com.example.expensetracker.common.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;

/**
 * Type-safe configuration properties record for scheduled notifications and recurring job calendars.
 */
@ConfigurationProperties(prefix = "app.notifications")
public record NotificationProperties(
        String zone,
        Scheduler scheduler
) {
    public static final ZoneId DEFAULT_ZONE = ZoneId.of("Asia/Kolkata");

    public NotificationProperties {
        zone = zone == null ? "" : zone.strip();
        if (scheduler == null) {
            scheduler = new Scheduler(true);
        }
    }

    /** Nested scheduler toggle group bound from {@code app.notifications.scheduler.*}. */
    public record Scheduler(boolean enabled) { }

    /** Convenience default instance when properties are absent (e.g., unit/slice tests). */
    public static NotificationProperties defaults() {
        return new NotificationProperties("", new Scheduler(true));
    }

    /**
     * Returns {@code clock} moved to the application's business zone (blank keeps the clock's own zone).
     * Use it for "what day is it for the user" decisions, never for persisted timestamps, which stay on UTC.
     */
    public static Clock inZone(Clock clock, String zone) {
        return zone == null || zone.isBlank() ? clock : clock.withZone(ZoneId.of(zone.strip()));
    }

    /** Resolves today's calendar date in the configured zone, or the clock's own zone when blank. */
    public LocalDate today(Clock clock) {
        return zone.isBlank()
                ? LocalDate.now(clock)
                : LocalDate.now(clock.withZone(ZoneId.of(zone)));
    }

    /** Resolves today's calendar date using the given fallback zone when {@link #zone()} is blank. */
    public LocalDate todayOrDefault(Clock clock, ZoneId fallbackZone) {
        ZoneId resolved = zone.isBlank() ? fallbackZone : ZoneId.of(zone);
        return LocalDate.now(clock.withZone(resolved));
    }

    /** Returns whether scheduled notifications are enabled. */
    public boolean schedulerEnabled() {
        return scheduler.enabled();
    }
}
