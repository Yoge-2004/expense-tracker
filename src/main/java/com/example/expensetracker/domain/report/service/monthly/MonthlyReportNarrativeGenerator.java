package com.example.expensetracker.domain.report.service.monthly;

import com.example.expensetracker.domain.budget.model.Budget;
import com.example.expensetracker.domain.expense.model.Expense;
import com.example.expensetracker.domain.goal.model.SavingsGoal;
import com.example.expensetracker.domain.income.mapper.IncomeRules;
import com.example.expensetracker.domain.income.model.Income;
import com.example.expensetracker.domain.income.model.IncomeKind;
import com.example.expensetracker.domain.report.dto.MonthlyReportDto;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * Generates narrative financial insight callouts for {@link MonthlyReportInsightBuilder} (SRP).
 */
final class MonthlyReportNarrativeGenerator {

    private static final BigDecimal HUNDRED = BigDecimal.valueOf(100);
    private static final Set<String> ESSENTIAL_KEYWORDS = Set.of(
            "rent", "grocer", "food", "util", "bill", "medic", "health", "emi", "fuel", "transport"
    );

    private MonthlyReportNarrativeGenerator() {}

    static List<String> buildInsights(
            String monthName,
            String userCurrency,
            BigDecimal totalIncome,
            BigDecimal netCashFlow,
            double savingsRate,
            BigDecimal totalOutflow,
            BigDecimal grossOutflow,
            BigDecimal totalReimbursed,
            List<MonthlyReportDto.CategoryReportDto> categoryBreakdown,
            List<MonthlyReportDto.BudgetReportDto> budgetStatuses,
            List<Budget> budgets,
            List<SavingsGoal> savingsGoals,
            List<Income> earned,
            List<Expense> expenses) {
        List<String> insights = new ArrayList<>();

        if (totalIncome.compareTo(BigDecimal.ZERO) > 0 && netCashFlow.compareTo(BigDecimal.ZERO) >= 0) {
            insights.add(String.format(Locale.ROOT, "You generated a net positive savings rate of %.1f%% in %s.",
                    savingsRate, monthName));
        } else if (netCashFlow.compareTo(BigDecimal.ZERO) < 0) {
            insights.add(String.format(Locale.ROOT, "Expenses exceeded income in %s resulting in a deficit of %s.",
                    monthName, netCashFlow.abs()));
        }

        if (!categoryBreakdown.isEmpty()) {
            MonthlyReportDto.CategoryReportDto topCat = categoryBreakdown.getFirst();
            insights.add(String.format(Locale.ROOT, "Top spending category was '%s' absorbing %.1f%% of all outflows.",
                    topCat.categoryName(), topCat.percentage()));
        }

        long exceededBudgets = budgetStatuses.stream()
                .filter(MonthlyReportDto.BudgetReportDto::isExceeded)
                .count();
        if (exceededBudgets > 0) {
            insights.add(String.format(Locale.ROOT, "%d budget limit%s exceeded during %s.",
                    exceededBudgets, exceededBudgets > 1 ? "s were" : " was", monthName));
        } else if (!budgets.isEmpty()) {
            insights.add("Exceptional budget discipline! All categories remained safely within established limits.");
        }

        long completedGoals = savingsGoals.stream()
                .filter(g -> "COMPLETED".equalsIgnoreCase(g.getStatus())
                        || (g.getTargetAmount() != null && g.getCurrentAmount() != null
                        && g.getCurrentAmount().compareTo(g.getTargetAmount()) >= 0))
                .count();
        if (completedGoals > 0) {
            insights.add(String.format(Locale.ROOT, "Congratulations! You have %d completed savings milestone%s.",
                    completedGoals, completedGoals > 1 ? "s" : ""));
        }

        BigDecimal salaryTotal = earned.stream()
                .filter(i -> IncomeRules.effectiveKind(i) == IncomeKind.SALARY
                        || (i.getDescription() != null && i.getDescription().toLowerCase(Locale.ROOT).contains("salary")))
                .map(MonthlyReportInsightBuilder::safeIncomeAmount)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        if (salaryTotal.compareTo(BigDecimal.ZERO) > 0 && totalOutflow.compareTo(BigDecimal.ZERO) > 0) {
            double coverage = salaryTotal.multiply(HUNDRED)
                    .divide(totalOutflow, 1, RoundingMode.HALF_UP)
                    .doubleValue();
            insights.add(String.format(Locale.ROOT,
                    "Salary Coverage: Active monthly salary covered %.1f%% of your total expenditures.",
                    coverage));
        }

        if (totalReimbursed.compareTo(BigDecimal.ZERO) > 0) {
            insights.add(String.format(Locale.ROOT,
                    "Reimbursements: %s %s came back this month, so net spending is %s %s instead of %s %s.",
                    userCurrency, totalReimbursed, userCurrency, totalOutflow, userCurrency, grossOutflow));
        }

        BigDecimal totalSaved = savingsGoals.stream()
                .map(g -> g.getCurrentAmount() != null ? g.getCurrentAmount() : BigDecimal.ZERO)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        if (totalOutflow.compareTo(BigDecimal.ZERO) > 0 && totalSaved.compareTo(BigDecimal.ZERO) > 0) {
            double runwayMonths = totalSaved.divide(totalOutflow, 1, RoundingMode.HALF_UP).doubleValue();
            insights.add(String.format(Locale.ROOT,
                    "Emergency Runway: Accumulated savings reserve (%s %s) provides ~%.1f months of runway at your current monthly burn rate.",
                    userCurrency, totalSaved, runwayMonths));
        }

        BigDecimal essentials = expenses.stream()
                .filter(MonthlyReportNarrativeGenerator::isEssentialExpense)
                .map(MonthlyReportInsightBuilder::safeExpenseAmount)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        if (grossOutflow.compareTo(BigDecimal.ZERO) > 0 && essentials.compareTo(BigDecimal.ZERO) > 0) {
            BigDecimal discretionary = grossOutflow.subtract(essentials).max(BigDecimal.ZERO);
            BigDecimal essPctBd = essentials.multiply(HUNDRED).divide(grossOutflow, 1, RoundingMode.HALF_UP);
            BigDecimal discPctBd = HUNDRED.subtract(essPctBd).max(BigDecimal.ZERO);
            insights.add(String.format(Locale.ROOT,
                    "Capital Allocation: Essentials accounted for %.1f%% (%s %s) while discretionary spending represented %.1f%% (%s %s).",
                    essPctBd.doubleValue(), userCurrency, essentials, discPctBd.doubleValue(), userCurrency, discretionary));
        }

        return insights;
    }

    private static boolean isEssentialExpense(Expense expense) {
        String cat = MonthlyReportInsightBuilder.safeCategoryName(expense, "").toLowerCase(Locale.ROOT);
        return !cat.isEmpty() && ESSENTIAL_KEYWORDS.stream().anyMatch(cat::contains);
    }
}
