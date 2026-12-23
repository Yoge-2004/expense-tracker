package com.example.expensetracker.domain.budget.model;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;

import java.time.LocalDate;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

@DisplayName("BudgetPeriod windows")
class BudgetPeriodTest {

    private static Budget custom(LocalDate start, LocalDate end, Integer intervalDays) {
        Budget budget = new Budget();
        budget.setStartDate(start);
        budget.setEndDate(end);
        budget.setIntervalDays(intervalDays);
        return budget;
    }

    private static LocalDate d(int month, int day) {
        return LocalDate.of(2026, month, day);
    }

    @Test
    @DisplayName("an N-day custom budget covers exactly N days, both ends inclusive")
    void customIntervalIsInclusive() {
        Budget budget = custom(d(12, 1), null, 7);
        assertArrayEquals(new LocalDate[]{d(12, 1), d(12, 7)}, BudgetPeriod.CUSTOM.calculateWindow(budget, d(12, 3)));
        assertArrayEquals(new LocalDate[]{d(12, 1), d(12, 7)}, BudgetPeriod.CUSTOM.calculateWindow(budget, d(12, 7)));
    }

    @Test
    @DisplayName("a custom interval budget moves on to the next cycle once a cycle is over")
    void customIntervalRollsForward() {
        Budget budget = custom(d(12, 1), null, 7);
        assertArrayEquals(new LocalDate[]{d(12, 8), d(12, 14)}, BudgetPeriod.CUSTOM.calculateWindow(budget, d(12, 8)));
        assertArrayEquals(new LocalDate[]{d(12, 8), d(12, 14)}, BudgetPeriod.CUSTOM.calculateWindow(budget, d(12, 10)));
        assertArrayEquals(new LocalDate[]{d(12, 22), d(12, 28)}, BudgetPeriod.CUSTOM.calculateWindow(budget, d(12, 23)));
    }

    @Test
    @DisplayName("a custom budget that has not started yet shows its first cycle")
    void customIntervalBeforeStart() {
        Budget budget = custom(d(12, 20), null, 7);
        assertArrayEquals(new LocalDate[]{d(12, 20), d(12, 26)}, BudgetPeriod.CUSTOM.calculateWindow(budget, d(12, 10)));
    }

    @Test
    @DisplayName("without a start date the window is the last N days, today included")
    void customIntervalWithoutStartLooksBack() {
        Budget budget = custom(null, null, 30);
        assertArrayEquals(new LocalDate[]{d(11, 11), d(12, 10)}, BudgetPeriod.CUSTOM.calculateWindow(budget, d(12, 10)));
    }

    @Test
    @DisplayName("an explicit date range always wins")
    void explicitRangeWins() {
        Budget budget = custom(d(10, 1), d(10, 31), 7);
        assertArrayEquals(new LocalDate[]{d(10, 1), d(10, 31)}, BudgetPeriod.CUSTOM.calculateWindow(budget, d(12, 10)));
    }

    @Test
    @DisplayName("weekly and monthly windows are unchanged")
    void calendarPeriods() {
        assertArrayEquals(new LocalDate[]{d(12, 7), d(12, 13)}, BudgetPeriod.WEEKLY.calculateWindow(new Budget(), d(12, 10)));
        assertArrayEquals(new LocalDate[]{d(12, 1), d(12, 31)}, BudgetPeriod.MONTHLY.calculateWindow(new Budget(), d(12, 10)));
    }
}
