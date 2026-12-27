package com.example.expensetracker.domain.report.service.statement;

import com.example.expensetracker.common.format.CurrencyFormats;
import java.util.Locale;

/**
 * Computes financial health scores, grades, and executive recommendations for financial statements.
 */
final class FinancialStatementRecommendationSupport {

    private FinancialStatementRecommendationSupport() {
    }

    static int calculateHealthScore(double savingsRate, double expenseTotal,
                                    double totalBudget, double recurringSpend, double runwayDays) {
        int score = 50;
        if (savingsRate >= 0.30) score += 30;
        else if (savingsRate >= 0.20) score += 25;
        else if (savingsRate >= 0.10) score += 15;
        else if (savingsRate > 0.0) score += 5;
        else score -= 15;

        if (totalBudget > 0) {
            double utilization = expenseTotal / totalBudget;
            if (utilization <= 0.80) score += 25;
            else if (utilization <= 1.0) score += 15;
            else score -= 20;
        } else {
            score += 15;
        }

        double recurringRatio = expenseTotal > 0 ? recurringSpend / expenseTotal : 0.0;
        if (recurringRatio <= 0.40) score += 25;
        else if (recurringRatio <= 0.60) score += 15;
        else score -= 10;

        if (runwayDays >= 90) score += 20;
        else if (runwayDays >= 30) score += 12;
        else if (runwayDays > 0) score += 5;
        else score -= 10;
        return Math.clamp(score, 15, 99);
    }

    static FinancialStatementAnalysis.Health healthFor(int score) {
        if (score >= 85) return new FinancialStatementAnalysis.Health(score, "GRADE A+", "EXCEPTIONAL CAPITAL EFFICIENCY");
        if (score >= 70) return new FinancialStatementAnalysis.Health(score, "GRADE A", "ROBUST FINANCIAL STABILITY");
        if (score >= 55) return new FinancialStatementAnalysis.Health(score, "GRADE B", "MODERATE - CONTROLLED EXPOSURE");
        if (score >= 40) return new FinancialStatementAnalysis.Health(score, "GRADE C", "VULNERABLE - BUDGET ELEVATED");
        return new FinancialStatementAnalysis.Health(score, "GRADE D", "CRITICAL DEFICIT - ACTION REQUIRED");
    }

    static FinancialStatementAnalysis.Recommendations recommendations(
            CurrencyFormats.Metadata currency,
            FinancialStatementAnalysis.CategoryAnalysis categories,
            FinancialStatementAnalysis.Allocation allocation,
            double netSurplus,
            double dailyBurn,
            double runwayDays,
            double runwayMonths,
            FinancialStatementAnalysis.GoalProgress goals) {
        String costOptimization = String.format(Locale.US,
                "Cost Optimization Priority: '%s' is your largest cost driver, consuming %.1f%% of expenditures (%s %,.2f). "
                        + "Trimming 10%% will redirect %s %,.2f/month back into capital surplus.",
                categories.leadingCategory(), categories.leadingCategorySharePercent(), currency.symbol(),
                categories.leadingCategorySpend(), currency.symbol(), categories.potentialMonthlySaving());

        String liquidity = Double.isInfinite(runwayDays)
                ? String.format(Locale.US,
                        "Liquidity & Survival Runway: At your current burn velocity of %s %,.2f/day, "
                                + "your net surplus of %s %,.2f provides effectively unlimited reserves (∞ days) "
                                + "since net burn is zero or negative.",
                        currency.symbol(), dailyBurn, currency.symbol(), Math.max(0.0, netSurplus))
                : String.format(Locale.US,
                        "Liquidity & Survival Runway: At your current burn velocity of %s %,.2f/day, "
                                + "your net surplus of %s %,.2f provides %.0f days (%.1f months) of reserves buffer.",
                        currency.symbol(), dailyBurn, currency.symbol(), Math.max(0.0, netSurplus), runwayDays, runwayMonths);

        String allocationText;
        if (allocation.wantsPercent() > 0.35) {
            allocationText = String.format(Locale.US,
                    "50/30/20 Macro Allocation Alert: Discretionary lifestyle 'Wants' consume %.1f%% of capital "
                            + "(exceeding the 30%% guideline by %.1f%%). Curbing non-essential outflow accelerates compounding.",
                    allocation.wantsPercent() * 100.0, (allocation.wantsPercent() - 0.30) * 100.0);
        } else if (allocation.savingsPercent() >= 0.20) {
            allocationText = String.format(Locale.US,
                    "50/30/20 Macro Allocation Optimal: Capital savings rate is %.1f%% "
                            + "(exceeding the 20%% target by +%.1f%%). Outstanding capital accumulation discipline.",
                    allocation.savingsPercent() * 100.0, (allocation.savingsPercent() - 0.20) * 100.0);
        } else {
            allocationText = String.format(Locale.US,
                    "50/30/20 Macro Allocation Deficit: Capital savings rate is currently %.1f%% "
                            + "(below recommended 20%% target). Aim to trim discretionary spend to close %.1f%% gap.",
                    allocation.savingsPercent() * 100.0, (0.20 - allocation.savingsPercent()) * 100.0);
        }

        String goalsText = goals.targetAmount() > 0
                ? String.format(Locale.US,
                        "Savings Goals Trajectory: Accumulated %s %,.2f toward total goal targets of %s %,.2f "
                                + "(%.1f%% achieved). Current retention pace supports continuous goal funding.",
                        currency.symbol(), goals.savedAmount(), currency.symbol(), goals.targetAmount(), goals.percentComplete())
                : "Savings Strategy Recommendation: No active savings goals detected. Establish defined capital targets "
                        + "(Emergency Reserve, Asset Investment) to maximize wealth growth.";
        return new FinancialStatementAnalysis.Recommendations(costOptimization, liquidity, allocationText, goalsText);
    }
}
