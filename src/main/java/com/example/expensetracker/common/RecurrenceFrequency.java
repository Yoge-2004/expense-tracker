package com.example.expensetracker.common;

import java.time.LocalDate;
import java.time.YearMonth;
import java.util.Locale;

/**
 * Encapsulates recurrence schedules and provides an extensible calculation strategy
 * for recurring expenses, recurring incomes, and recurring savings plans.
 * <p>
 * Follows the Open/Closed Principle (OCP) by encapsulating polymorphic interval calculation,
 * allowing new frequencies (e.g. BIWEEKLY, QUARTERLY, SEMI_ANNUALLY) to be defined
 * in a single cohesive place without modifying consuming services.
 * </p>
 */
public enum RecurrenceFrequency {
    DAILY {
        @Override
        public LocalDate nextOccurrence(LocalDate current, Integer intervalDays, LocalDate anchor) {
            return current.plusDays(1);
        }
    },
    WEEKLY {
        @Override
        public LocalDate nextOccurrence(LocalDate current, Integer intervalDays, LocalDate anchor) {
            return current.plusWeeks(1);
        }
    },
    BIWEEKLY {
        @Override
        public LocalDate nextOccurrence(LocalDate current, Integer intervalDays, LocalDate anchor) {
            return current.plusWeeks(2);
        }
    },
    MONTHLY {
        @Override
        public LocalDate nextOccurrence(LocalDate current, Integer intervalDays, LocalDate anchor) {
            return addMonthsKeepingDay(current, 1, anchor);
        }
    },
    QUARTERLY {
        @Override
        public LocalDate nextOccurrence(LocalDate current, Integer intervalDays, LocalDate anchor) {
            return addMonthsKeepingDay(current, 3, anchor);
        }
    },
    SEMI_ANNUALLY {
        @Override
        public LocalDate nextOccurrence(LocalDate current, Integer intervalDays, LocalDate anchor) {
            return addMonthsKeepingDay(current, 6, anchor);
        }
    },
    YEARLY {
        @Override
        public LocalDate nextOccurrence(LocalDate current, Integer intervalDays, LocalDate anchor) {
            LocalDate reference = anchor != null ? anchor : current;
            YearMonth target = YearMonth.of(current.getYear() + 1, reference.getMonth());
            return target.atDay(Math.min(reference.getDayOfMonth(), target.lengthOfMonth()));
        }
    },
    CUSTOM {
        @Override
        public LocalDate nextOccurrence(LocalDate current, Integer intervalDays, LocalDate anchor) {
            int days = (intervalDays != null && intervalDays > 0) ? intervalDays : 30;
            return current.plusDays(days);
        }
    };

    /**
     * Calculates the subsequent occurrence.
     * <p>
     * Month-based frequencies clamp to the length of the target month, so a schedule that started on the 31st
     * lands on Feb 28 and then returns to Mar 31 <em>only if</em> the original day is known. Deriving every date
     * from the previous (already clamped) one would drift to the 28th forever, which is why callers should pass
     * the {@code anchor}: the date the schedule originally started on.
     *
     * @param current      the occurrence that was just processed (the current due date)
     * @param intervalDays optional custom interval in days
     * @param anchor       the date the schedule originally started on, or {@code null} to use {@code current}
     * @return the calculated next occurrence date
     */
    public abstract LocalDate nextOccurrence(LocalDate current, Integer intervalDays, LocalDate anchor);

    /**
     * Calculates the subsequent occurrence from {@code current} alone (no anchor day available).
     */
    public LocalDate nextOccurrence(LocalDate current, Integer intervalDays) {
        return nextOccurrence(current, intervalDays, null);
    }

    private static LocalDate addMonthsKeepingDay(LocalDate current, int months, LocalDate anchor) {
        int day = anchor != null ? anchor.getDayOfMonth() : current.getDayOfMonth();
        YearMonth target = YearMonth.from(current).plusMonths(months);
        return target.atDay(Math.min(day, target.lengthOfMonth()));
    }

    /**
     * Parses a raw frequency string into a typed {@link RecurrenceFrequency}.
     * Defaults safely to {@link #MONTHLY} for null, blank, or unrecognized strings.
     *
     * @param raw the raw frequency string
     * @return the resolved {@link RecurrenceFrequency}
     */
    public static RecurrenceFrequency fromString(String raw) {
        if (raw == null || raw.isBlank()) {
            return MONTHLY;
        }
        String normalized = raw.trim().toUpperCase(Locale.ROOT).replace("-", "_").replace(" ", "_");
        if ("BI_WEEKLY".equals(normalized)) {
            return BIWEEKLY;
        }
        try {
            return RecurrenceFrequency.valueOf(normalized);
        } catch (IllegalArgumentException _) {
            return MONTHLY;
        }
    }
}
