package com.example.expensetracker.domain.report.service.statement;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.NavigableMap;
import java.util.Objects;
import java.util.Set;
import java.util.TreeMap;

import org.springframework.stereotype.Component;

import com.example.expensetracker.common.format.CurrencyFormats;
import com.example.expensetracker.domain.budget.model.Budget;
import com.example.expensetracker.domain.expense.model.Expense;
import com.example.expensetracker.domain.goal.model.SavingsGoal;
import com.example.expensetracker.domain.income.model.Income;
import com.example.expensetracker.domain.user.model.User;

/** Builds reusable, presentation-independent metrics for financial statement exports. */
@Component
public class FinancialStatementAnalysisService {

    private static final double DAYS_PER_MONTH = 30.4;
    private static final double PARETO_CUTOFF = 0.80;
    private static final BigDecimal HUNDRED = BigDecimal.valueOf(100);
    private static final Set<String> NEEDS_KEYWORDS = Set.of(
            "food", "groceries", "grocery", "rent", "housing", "mortgage", "utilities", "utility",
            "electric", "electricity", "water", "gas", "internet", "transport", "transportation",
            "fuel", "petrol", "diesel", "health", "medical", "medicine", "doctor", "insurance",
            "education", "loan", "emi", "tax", "bills", "bill"
    );

    private final Clock clock;

    public FinancialStatementAnalysisService(Clock clock) {
        this.clock = clock != null ? clock : Clock.systemUTC();
    }

    public FinancialStatementAnalysis analyze(User user, String preferredCurrency,
                                              List<Expense> expenses, List<Income> incomes,
                                              List<SavingsGoal> savingsGoals, List<Budget> budgets) {
        List<Expense> safeExpenses = expenses == null ? List.of()
                : expenses.stream().filter(Objects::nonNull).toList();
        List<Income> safeIncomes = incomes == null ? List.of()
                : incomes.stream().filter(Objects::nonNull).toList();
        List<SavingsGoal> safeGoals = savingsGoals == null ? List.of()
                : savingsGoals.stream().filter(Objects::nonNull).toList();
        List<Budget> safeBudgets = budgets == null ? List.of()
                : budgets.stream().filter(Objects::nonNull).toList();

        CurrencyFormats.Metadata currency = CurrencyFormats.resolve(
                preferredCurrency, user != null ? user.getCurrency() : null);
        FinancialStatementTotals totals = FinancialStatementTotals.calculate(safeExpenses, safeIncomes);
        BigDecimal incomeTotalBd = totals.earnedIncome();
        BigDecimal expenseTotalBd = totals.expenses();
        BigDecimal netSurplusBd = incomeTotalBd.subtract(expenseTotalBd);
        double incomeTotal = incomeTotalBd.doubleValue();
        double expenseTotal = expenseTotalBd.doubleValue();
        double netSurplus = netSurplusBd.doubleValue();
        double savingsRate = incomeTotalBd.compareTo(BigDecimal.ZERO) > 0 && netSurplusBd.compareTo(BigDecimal.ZERO) > 0
                ? netSurplusBd.divide(incomeTotalBd, 6, RoundingMode.HALF_UP).doubleValue()
                : 0.0;

        Map<String, BigDecimal> budgetByCategoryBd = budgetLimits(safeBudgets);
        Map<String, BigDecimal> categoryTotalsBd = new LinkedHashMap<>();
        NavigableMap<LocalDate, BigDecimal> dailyAmountsBd = new TreeMap<>();
        BigDecimal needsSpendBd = BigDecimal.ZERO;
        BigDecimal wantsSpendBd = BigDecimal.ZERO;
        BigDecimal recurringSpendBd = BigDecimal.ZERO;

        for (Expense expense : safeExpenses) {
            if (expense == null) {
                continue;
            }

            BigDecimal amount = expense.getAmount() != null ? expense.getAmount() : BigDecimal.ZERO;
            String categoryName = expense.getCategory() == null ? null : expense.getCategory().getName();
            String categoryKey = categoryName == null || categoryName.isBlank()
                    ? "Uncategorized" : categoryName.trim();
            categoryTotalsBd.merge(categoryKey, amount, BigDecimal::add);

            LocalDate expenseDate = expense.getExpenseDate();
            if (expenseDate != null) {
                dailyAmountsBd.merge(expenseDate, amount, BigDecimal::add);
            }

            if (expense.isRecurring()) {
                recurringSpendBd = recurringSpendBd.add(amount);
            }

            if (isNeedCategory(categoryName)) {
                needsSpendBd = needsSpendBd.add(amount);
            } else {
                wantsSpendBd = wantsSpendBd.add(amount);
            }
        }

        if (categoryTotalsBd.isEmpty()) {
            categoryTotalsBd.put("General Expenses", BigDecimal.ZERO);
        }

        LocalDate today = LocalDate.now(clock);
        if (dailyAmountsBd.isEmpty()) {
            dailyAmountsBd.put(today.minusDays(2), BigDecimal.ZERO);
            dailyAmountsBd.put(today.minusDays(1), BigDecimal.ZERO);
            dailyAmountsBd.put(today, BigDecimal.ZERO);
        }

        long spanDays = ChronoUnit.DAYS.between(dailyAmountsBd.firstKey(), dailyAmountsBd.lastKey()) + 1L;
        int activeDays = (int) Math.clamp(spanDays, 1L, Integer.MAX_VALUE);
        double dailyBurn = expenseTotal / activeDays;
        double runwayDays = dailyBurn > 0
                ? (netSurplus > 0 ? netSurplus / dailyBurn : 0.0)
                : Double.POSITIVE_INFINITY;
        double runwayMonths = Double.isInfinite(runwayDays) ? Double.POSITIVE_INFINITY : runwayDays / DAYS_PER_MONTH;

        BigDecimal positiveSurplusBd = netSurplusBd.max(BigDecimal.ZERO);
        BigDecimal allocatedBd = expenseTotalBd.add(positiveSurplusBd);
        if (allocatedBd.compareTo(BigDecimal.ZERO) <= 0) {
            allocatedBd = BigDecimal.ONE;
        }
        FinancialStatementAnalysis.Allocation allocation = new FinancialStatementAnalysis.Allocation(
                needsSpendBd.doubleValue(),
                wantsSpendBd.doubleValue(),
                needsSpendBd.divide(allocatedBd, 6, RoundingMode.HALF_UP).doubleValue(),
                wantsSpendBd.divide(allocatedBd, 6, RoundingMode.HALF_UP).doubleValue(),
                positiveSurplusBd.divide(allocatedBd, 6, RoundingMode.HALF_UP).doubleValue()
        );

        BigDecimal totalBudgetBd = budgetByCategoryBd.values().stream().reduce(BigDecimal.ZERO, BigDecimal::add);
        int healthScore = calculateHealthScore(savingsRate, expenseTotal, totalBudgetBd.doubleValue(),
                recurringSpendBd.doubleValue(), runwayDays);
        FinancialStatementAnalysis.Health health = healthFor(healthScore);
        FinancialStatementAnalysis.CategoryAnalysis categoryAnalysis = analyzeCategories(categoryTotalsBd, expenseTotalBd);
        FinancialStatementAnalysis.GoalProgress goals = analyzeGoals(safeGoals);
        FinancialStatementAnalysis.Recommendations recommendations = recommendations(
                currency, categoryAnalysis, allocation, netSurplus, dailyBurn, runwayDays, runwayMonths, goals);

        Map<String, Double> budgetByCategory = new LinkedHashMap<>();
        budgetByCategoryBd.forEach((cat, limit) -> budgetByCategory.put(cat, limit.doubleValue()));

        NavigableMap<String, Double> dailyTotals = new TreeMap<>();
        dailyAmountsBd.forEach((date, amount) -> dailyTotals.put(date.toString(), amount.doubleValue()));

        return new FinancialStatementAnalysis(
                currency,
                totals,
                new FinancialStatementAnalysis.BudgetAnalysis(budgetByCategory, totalBudgetBd.doubleValue()),
                categoryAnalysis,
                new FinancialStatementAnalysis.CashFlow(
                        dailyTotals, activeDays, incomeTotal, expenseTotal, netSurplus, savingsRate,
                        dailyBurn, dailyBurn * DAYS_PER_MONTH, runwayDays, runwayMonths),
                allocation,
                health,
                goals,
                recommendations
        );
    }

    private boolean isNeedCategory(String categoryName) {
        if (categoryName == null || categoryName.isBlank()) {
            return false;
        }
        String normalized = categoryName.toLowerCase(Locale.ROOT);
        return NEEDS_KEYWORDS.stream().anyMatch(normalized::contains);
    }

    private Map<String, BigDecimal> budgetLimits(List<Budget> budgets) {
        Map<String, BigDecimal> limits = new LinkedHashMap<>();
        for (Budget budget : budgets) {
            if (budget != null && budget.getCategory() != null && budget.getCategory().getName() != null
                    && !budget.getCategory().getName().isBlank() && budget.getLimitAmount() != null) {
                limits.merge(budget.getCategory().getName().trim(), budget.getLimitAmount(), BigDecimal::add);
            }
        }
        return limits;
    }

    private int calculateHealthScore(double savingsRate, double expenseTotal,
                                     double totalBudget,
                                     double recurringSpend, double runwayDays) {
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

    private FinancialStatementAnalysis.Health healthFor(int score) {
        if (score >= 85) return new FinancialStatementAnalysis.Health(score, "GRADE A+", "EXCEPTIONAL CAPITAL EFFICIENCY");
        if (score >= 70) return new FinancialStatementAnalysis.Health(score, "GRADE A", "ROBUST FINANCIAL STABILITY");
        if (score >= 55) return new FinancialStatementAnalysis.Health(score, "GRADE B", "MODERATE - CONTROLLED EXPOSURE");
        if (score >= 40) return new FinancialStatementAnalysis.Health(score, "GRADE C", "VULNERABLE - BUDGET ELEVATED");
        return new FinancialStatementAnalysis.Health(score, "GRADE D", "CRITICAL DEFICIT - ACTION REQUIRED");
    }

    private FinancialStatementAnalysis.CategoryAnalysis analyzeCategories(
            Map<String, BigDecimal> categoryTotals, BigDecimal expenseTotal) {
        List<Map.Entry<String, BigDecimal>> sortedBd = categoryTotals.entrySet().stream()
                .sorted(Map.Entry.<String, BigDecimal>comparingByValue(Comparator.reverseOrder())
                        .thenComparing(Map.Entry::getKey))
                .toList();

        List<Map.Entry<String, Double>> sortedCategories = sortedBd.stream()
                .map(entry -> Map.entry(entry.getKey(), entry.getValue().doubleValue()))
                .toList();

        BigDecimal runningTotal = BigDecimal.ZERO;
        boolean hasSpend = expenseTotal.compareTo(BigDecimal.ZERO) > 0;
        Map<String, String> paretoTiers = new HashMap<>();
        for (Map.Entry<String, BigDecimal> entry : sortedBd) {
            double priorShare = hasSpend
                    ? runningTotal.divide(expenseTotal, 6, RoundingMode.HALF_UP).doubleValue()
                    : 0.0;
            runningTotal = runningTotal.add(entry.getValue());
            paretoTiers.put(entry.getKey(), priorShare < PARETO_CUTOFF
                    ? "TIER A (VITAL FEW — PARETO 80%)" : "TIER B (USEFUL MANY)");
        }

        String leadingCategory = sortedBd.isEmpty() ? "General" : sortedBd.getFirst().getKey();
        BigDecimal leadingSpendBd = sortedBd.isEmpty() ? BigDecimal.ZERO : sortedBd.getFirst().getValue();
        double leadingSpend = leadingSpendBd.doubleValue();
        double share = hasSpend
                ? leadingSpendBd.multiply(HUNDRED).divide(expenseTotal, 4, RoundingMode.HALF_UP).doubleValue()
                : 0.0;
        double potentialSaving = leadingSpendBd.multiply(BigDecimal.valueOf(0.10)).doubleValue();
        return new FinancialStatementAnalysis.CategoryAnalysis(
                sortedCategories, paretoTiers, leadingCategory, leadingSpend, share, potentialSaving);
    }

    private FinancialStatementAnalysis.GoalProgress analyzeGoals(List<SavingsGoal> savingsGoals) {
        BigDecimal target = BigDecimal.ZERO;
        BigDecimal saved = BigDecimal.ZERO;
        for (SavingsGoal goal : savingsGoals) {
            if (goal == null) {
                continue;
            }
            if (goal.getTargetAmount() != null) {
                target = target.add(goal.getTargetAmount());
            }
            if (goal.getCurrentAmount() != null) {
                saved = saved.add(goal.getCurrentAmount());
            }
        }
        double progress = target.compareTo(BigDecimal.ZERO) > 0
                ? saved.multiply(HUNDRED).divide(target, 4, RoundingMode.HALF_UP).doubleValue()
                : 0.0;
        return new FinancialStatementAnalysis.GoalProgress(target.doubleValue(), saved.doubleValue(), progress);
    }

    private FinancialStatementAnalysis.Recommendations recommendations(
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
