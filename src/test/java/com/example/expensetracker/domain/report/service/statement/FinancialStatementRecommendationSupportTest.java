package com.example.expensetracker.domain.report.service.statement;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.example.expensetracker.common.format.CurrencyFormats;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/**
 * Boundary and mutation-killing unit tests for {@link FinancialStatementRecommendationSupport}.
 */
class FinancialStatementRecommendationSupportTest {

    @ParameterizedTest
    @CsvSource({
            // Best possible raw score: 50 + 30 + 25 + 25 + 20 = 150 -> clamped to 99
            "0.30, 800.0, 1000.0, 320.0, 90.0, 99",
            // Worst possible raw score: 50 - 15 - 20 - 10 - 10 = -5 -> clamped to 15
            "0.00, 1200.0, 1000.0, 800.0, 0.0, 15",
            // Savings tier boundary 0.20 (25), budget=0 (15), recurring=0.40 (25), runway=30 (12) -> 50+25+15+25+12=127 -> 99
            "0.20, 1000.0, 0.0, 400.0, 30.0, 99",
            // Savings 0.10 (15), budget util=1.0 (15), recurring=0.60 (15), runway=1 (5) -> 50+15+15+15+5=100 -> 99
            "0.10, 1000.0, 1000.0, 600.0, 1.0, 99",
            // Savings 0.05 (5), budget util>1.0 (-20), recurring>0.60 (-10), runway=0 (-10) -> 50+5-20-10-10=15
            "0.05, 1100.0, 1000.0, 700.0, 0.0, 15",
            // Savings 0.05 (5), budget util=1.0 (15), recurring=0.60 (15), runway=0 (-10) -> 50+5+15+15-10=75
            "0.05, 1000.0, 1000.0, 600.0, 0.0, 75",
            // Savings -0.01 (-15), budget=0 (15), recurring=0.50 (15), runway=15 (5) -> 50-15+15+15+5=70
            "-0.01, 500.0, 0.0, 250.0, 15.0, 70",
            // Savings 0.0 (-15), budget=1000 util=0.80 (25), recurring>0.60 (-10), runway=40 (12) -> 50-15+25-10+12=62
            "0.0, 800.0, 1000.0, 600.01, 40.0, 62",
            // Zero expenses with zero budget: 50 - 15 + 15 + 25 - 10 = 65
            "0.0, 0.0, 0.0, 0.0, 0.0, 65",
            // Savings 0.15 (15), budget util=1.01 (-20), recurring=0.61 (-10), runway=30 (12) -> 50+15-20-10+12=47
            "0.15, 1010.0, 1000.0, 616.1, 30.0, 47",
            // Savings 0.09 (5), budget util=0.81 (15), recurring=0.41 (15), runway=0 (-10) -> 50+5+15+15-10=75
            "0.09, 810.0, 1000.0, 332.1, 0.0, 75",
            // Savings 0.29 (25), budget util=1.01 (-20), recurring=0.61 (-10), runway=1 (5) -> 50+25-20-10+5=50
            "0.29, 1010.0, 1000.0, 616.1, 1.0, 50",
            // Savings 0.01 (5), budget util=1.2 (-20), recurring=0.70 (-10), runway=10 (5) -> 50+5-20-10+5=30
            "0.01, 1200.0, 1000.0, 840.0, 10.0, 30"
    })
    void calculateHealthScoreRespectsEveryThresholdAndClamp(
            double savingsRate, double expenseTotal, double totalBudget,
            double recurringSpend, double runwayDays, int expected) {
        assertEquals(expected, FinancialStatementRecommendationSupport.calculateHealthScore(
                savingsRate, expenseTotal, totalBudget, recurringSpend, runwayDays));
    }

    @ParameterizedTest
    @CsvSource({
            "99, GRADE A+, EXCEPTIONAL CAPITAL EFFICIENCY",
            "85, GRADE A+, EXCEPTIONAL CAPITAL EFFICIENCY",
            "84, GRADE A, ROBUST FINANCIAL STABILITY",
            "70, GRADE A, ROBUST FINANCIAL STABILITY",
            "69, GRADE B, MODERATE - CONTROLLED EXPOSURE",
            "55, GRADE B, MODERATE - CONTROLLED EXPOSURE",
            "54, GRADE C, VULNERABLE - BUDGET ELEVATED",
            "40, GRADE C, VULNERABLE - BUDGET ELEVATED",
            "39, GRADE D, CRITICAL DEFICIT - ACTION REQUIRED",
            "15, GRADE D, CRITICAL DEFICIT - ACTION REQUIRED"
    })
    void healthForMapsExactGradeBoundaries(int score, String expectedGrade, String expectedStatus) {
        FinancialStatementAnalysis.Health health = FinancialStatementRecommendationSupport.healthFor(score);
        assertEquals(score, health.score());
        assertEquals(expectedGrade, health.grade());
        assertEquals(expectedStatus, health.status());
    }

    @Test
    void recommendationsHandlesInfiniteRunwayWantsAlertAndActiveGoals() {
        var currency = CurrencyFormats.resolve("INR");
        var categories = new FinancialStatementAnalysis.CategoryAnalysis(
                List.of(Map.entry("Housing", 20000.0)),
                Map.of("Housing", "A"),
                "Housing",
                20000.0,
                50.0,
                2000.0
        );
        var allocation = new FinancialStatementAnalysis.Allocation(10000.0, 16000.0, 0.40, 0.40, 0.20);
        var goals = new FinancialStatementAnalysis.GoalProgress(100000.0, 40000.0, 40.0);

        var rec = FinancialStatementRecommendationSupport.recommendations(
                currency, categories, allocation, 12000.0, 0.0, Double.POSITIVE_INFINITY, Double.POSITIVE_INFINITY, goals);

        assertTrue(rec.costOptimization().contains("Housing"));
        assertTrue(rec.costOptimization().contains("50.0%"));
        assertTrue(rec.costOptimization().contains("2,000.00/month"));
        assertTrue(rec.liquidity().contains("unlimited reserves"));
        assertTrue(rec.liquidity().contains("12,000.00"));
        assertTrue(rec.allocation().contains("Macro Allocation Alert"));
        assertTrue(rec.allocation().contains("40.0%"));
        assertTrue(rec.allocation().contains("10.0%"));
        assertTrue(rec.goals().contains("40,000.00"));
        assertTrue(rec.goals().contains("100,000.00"));
        assertTrue(rec.goals().contains("40.0% achieved"));
    }

    @Test
    void recommendationsHandlesFiniteRunwayOptimalSavingsAndEmptyGoals() {
        var currency = CurrencyFormats.resolve("USD");
        var categories = new FinancialStatementAnalysis.CategoryAnalysis(
                List.of(Map.entry("Food", 500.0)),
                Map.of("Food", "A"),
                "Food",
                500.0,
                25.0,
                50.0
        );
        var allocation = new FinancialStatementAnalysis.Allocation(500.0, 300.0, 0.50, 0.30, 0.20);
        var goals = new FinancialStatementAnalysis.GoalProgress(0.0, 0.0, 0.0);

        var rec = FinancialStatementRecommendationSupport.recommendations(
                currency, categories, allocation, -100.0, 50.0, 45.0, 1.5, goals);

        assertTrue(rec.liquidity().contains("0.00 provides 45 days (1.5 months)"));
        assertTrue(rec.allocation().contains("Macro Allocation Optimal"));
        assertTrue(rec.allocation().contains("20.0%"));
        assertTrue(rec.allocation().contains("+0.0%"));
        assertTrue(rec.goals().contains("No active savings goals detected"));
    }

    @Test
    void recommendationsHandlesSavingsDeficitWhenWantsAtOrBelowThreshold() {
        var currency = CurrencyFormats.resolve("USD");
        var categories = new FinancialStatementAnalysis.CategoryAnalysis(
                List.of(Map.entry("Bills", 400.0)),
                Map.of("Bills", "A"),
                "Bills",
                400.0,
                40.0,
                40.0
        );
        var allocation = new FinancialStatementAnalysis.Allocation(550.0, 350.0, 0.55, 0.35, 0.10);
        var goals = new FinancialStatementAnalysis.GoalProgress(0.0, 0.0, 0.0);

        var rec = FinancialStatementRecommendationSupport.recommendations(
                currency, categories, allocation, 500.0, 10.0, 50.0, 1.7, goals);

        assertTrue(rec.allocation().contains("Macro Allocation Deficit"));
        assertTrue(rec.allocation().contains("10.0%"));
        assertTrue(rec.allocation().contains("close 10.0% gap"));
    }
}
