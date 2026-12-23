package com.example.expensetracker.common;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.time.LocalDate;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

@DisplayName("RecurrenceFrequency")
class RecurrenceFrequencyTest {

    private static LocalDate walk(RecurrenceFrequency frequency, LocalDate anchor, int steps) {
        LocalDate current = anchor;
        for (int i = 0; i < steps; i++) {
            current = frequency.nextOccurrence(current, null, anchor);
        }
        return current;
    }

    @Test
    @DisplayName("monthly schedule started on the 31st returns to the 31st after a short month")
    void monthlyKeepsTheOriginalDayOfMonth() {
        LocalDate start = LocalDate.of(2027, 1, 31);
        assertEquals(LocalDate.of(2027, 2, 28), walk(RecurrenceFrequency.MONTHLY, start, 1));
        assertEquals(LocalDate.of(2027, 3, 31), walk(RecurrenceFrequency.MONTHLY, start, 2));
        assertEquals(LocalDate.of(2027, 4, 30), walk(RecurrenceFrequency.MONTHLY, start, 3));
        assertEquals(LocalDate.of(2027, 5, 31), walk(RecurrenceFrequency.MONTHLY, start, 4));
    }

    @Test
    @DisplayName("quarterly and semi-annual schedules clamp to month end without drifting")
    void quarterlyAndSemiAnnualKeepTheOriginalDay() {
        LocalDate start = LocalDate.of(2026, 11, 30);
        assertEquals(LocalDate.of(2027, 2, 28), walk(RecurrenceFrequency.QUARTERLY, start, 1));
        assertEquals(LocalDate.of(2027, 5, 30), walk(RecurrenceFrequency.QUARTERLY, start, 2));
        assertEquals(LocalDate.of(2027, 5, 30), walk(RecurrenceFrequency.SEMI_ANNUALLY, start, 1));
    }

    @Test
    @DisplayName("yearly schedule started on Feb 29 returns to Feb 29 in the next leap year")
    void yearlyReturnsToLeapDay() {
        LocalDate start = LocalDate.of(2028, 2, 29);
        assertEquals(LocalDate.of(2029, 2, 28), walk(RecurrenceFrequency.YEARLY, start, 1));
        assertEquals(LocalDate.of(2032, 2, 29), walk(RecurrenceFrequency.YEARLY, start, 4));
    }

    @Test
    @DisplayName("without an anchor the previous behaviour is unchanged")
    void withoutAnchorUsesTheCurrentDate() {
        assertEquals(LocalDate.of(2027, 2, 28),
                RecurrenceFrequency.MONTHLY.nextOccurrence(LocalDate.of(2027, 1, 31), null));
        assertEquals(LocalDate.of(2027, 3, 28),
                RecurrenceFrequency.MONTHLY.nextOccurrence(LocalDate.of(2027, 2, 28), null));
    }

    @Test
    @DisplayName("day, week and custom frequencies ignore the anchor")
    void fixedLengthFrequencies() {
        LocalDate date = LocalDate.of(2026, 12, 10);
        LocalDate anchor = LocalDate.of(2026, 1, 31);
        assertEquals(date.plusDays(1), RecurrenceFrequency.DAILY.nextOccurrence(date, null, anchor));
        assertEquals(date.plusWeeks(1), RecurrenceFrequency.WEEKLY.nextOccurrence(date, null, anchor));
        assertEquals(date.plusWeeks(2), RecurrenceFrequency.BIWEEKLY.nextOccurrence(date, null, anchor));
        assertEquals(date.plusDays(45), RecurrenceFrequency.CUSTOM.nextOccurrence(date, 45, anchor));
        assertEquals(date.plusDays(30), RecurrenceFrequency.CUSTOM.nextOccurrence(date, null, anchor));
    }
}
