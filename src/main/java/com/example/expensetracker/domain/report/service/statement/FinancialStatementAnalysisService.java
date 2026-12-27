package com.example.expensetracker.domain.report.service.statement;

import com.example.expensetracker.common.format.CurrencyFormats;
import com.example.expensetracker.domain.budget.model.Budget;
import com.example.expensetracker.domain.expense.model.Expense;
import com.example.expensetracker.domain.goal.model.SavingsGoal;
import com.example.expensetracker.domain.income.model.Income;
import com.example.expensetracker.domain.user.model.User;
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
        int healthScore = FinancialStatementRecommendationSupport.calculateHealthScore(
                savingsRate, expenseTotal, totalBudgetBd.doubleValue(), recurringSpendBd.doubleValue(), runwayDays);
        FinancialStatementAnalysis.Health health = FinancialStatementRecommendationSupport.healthFor(healthScore);
        FinancialStatementAnalysis.CategoryAnalysis categoryAnalysis = analyzeCategories(categoryTotalsBd, expenseTotalBd);
        FinancialStatementAnalysis.GoalProgress goals = analyzeGoals(safeGoals);
        FinancialStatementAnalysis.Recommendations recommendations = FinancialStatementRecommendationSupport.recommendations(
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
}
