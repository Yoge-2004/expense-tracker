package com.example.expensetracker.domain.report.service.monthly;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.Month;
import java.time.format.TextStyle;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

import org.springframework.stereotype.Component;

import com.example.expensetracker.domain.budget.model.Budget;
import com.example.expensetracker.domain.expense.dto.ExpenseDto;
import com.example.expensetracker.domain.expense.mapper.ExpenseMapper;
import com.example.expensetracker.domain.expense.model.Expense;
import com.example.expensetracker.domain.goal.dto.SavingsGoalDto;
import com.example.expensetracker.domain.goal.mapper.SavingsGoalMapper;
import com.example.expensetracker.domain.goal.model.SavingsGoal;
import com.example.expensetracker.domain.income.dto.IncomeDto;
import com.example.expensetracker.domain.income.mapper.IncomeMapper;
import com.example.expensetracker.domain.income.mapper.IncomeRules;
import com.example.expensetracker.domain.income.model.Income;
import com.example.expensetracker.domain.income.model.IncomeKind;
import com.example.expensetracker.domain.report.dto.MonthlyReportDto;
import com.example.expensetracker.domain.user.model.User;

/**
 * Pure domain calculator responsible for aggregating monthly transactions,
 * budget utilization, savings milestones, and narrative financial insights
 * into a {@link MonthlyReportDto}.
 *
 * <p>Separated from {@link MonthlyReportServiceImpl} to satisfy the Single
 * Responsibility Principle (SRP) and keep calculation logic independent of persistence,
 * email delivery, and scheduling infrastructure.</p>
 */
@Component
public class MonthlyReportInsightBuilder {

    private static final BigDecimal HUNDRED = BigDecimal.valueOf(100);
    private static final Set<String> ESSENTIAL_KEYWORDS = Set.of(
            "rent", "grocer", "food", "util", "bill", "medic", "health", "emi", "fuel", "transport"
    );

    private static final Comparator<Expense> EXPENSE_AMOUNT_DESC = Comparator
            .comparing(MonthlyReportInsightBuilder::safeExpenseAmount, Comparator.reverseOrder())
            .thenComparing(Expense::getExpenseDate, Comparator.nullsLast(Comparator.reverseOrder()))
            .thenComparing(Expense::getId, Comparator.nullsLast(Comparator.reverseOrder()));

    private static final Comparator<Income> INCOME_DATE_DESC = Comparator
            .comparing(Income::getIncomeDate, Comparator.nullsLast(Comparator.reverseOrder()))
            .thenComparing(Income::getId, Comparator.nullsLast(Comparator.reverseOrder()));

    /**
     * Computes a full monthly report DTO and narrative insights from already-loaded domain records.
     *
     * @param user         target user
     * @param year         target calendar year
     * @param month        target calendar month (1-12)
     * @param expenses     expenses within the month
     * @param incomes      incomes whose effective month matches {@code year}-{@code month}
     * @param savingsGoals user's savings goals
     * @param budgets      user's configured budgets
     * @return assembled {@link MonthlyReportDto}
     */
    public MonthlyReportDto buildReport(
            User user,
            int year,
            int month,
            List<Expense> expenses,
            List<Income> incomes,
            List<SavingsGoal> savingsGoals,
            List<Budget> budgets) {
        LocalDate startDate = LocalDate.of(year, month, 1);

        List<Expense> safeExpenses = expenses == null ? List.of()
                : expenses.stream().filter(Objects::nonNull).toList();
        List<Income> safeIncomes = incomes == null ? List.of()
                : incomes.stream().filter(Objects::nonNull).toList();
        List<SavingsGoal> safeGoals = savingsGoals == null ? List.of()
                : savingsGoals.stream().filter(Objects::nonNull).toList();
        List<Budget> safeBudgets = budgets == null ? List.of()
                : budgets.stream().filter(Objects::nonNull).toList();

        List<Income> reimbursements = safeIncomes.stream()
                .filter(IncomeRules::offsetsExpenses)
                .toList();
        List<Income> earned = safeIncomes.stream()
                .filter(IncomeRules::countsTowardIncome)
                .toList();

        BigDecimal grossOutflow = safeExpenses.stream()
                .map(MonthlyReportInsightBuilder::safeExpenseAmount)
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        BigDecimal totalReimbursed = reimbursements.stream()
                .map(MonthlyReportInsightBuilder::safeIncomeAmount)
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        BigDecimal totalOutflow = grossOutflow.subtract(totalReimbursed).max(BigDecimal.ZERO);
        BigDecimal totalIncome = earned.stream()
                .map(MonthlyReportInsightBuilder::safeIncomeAmount)
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        BigDecimal netCashFlow = totalIncome.subtract(totalOutflow);
        double savingsRate = calculateSavingsRate(totalIncome, netCashFlow);

        int daysInMonth = startDate.lengthOfMonth();
        BigDecimal dailyAverage = daysInMonth > 0 && totalOutflow.compareTo(BigDecimal.ZERO) > 0
                ? totalOutflow.divide(BigDecimal.valueOf(daysInMonth), 2, RoundingMode.HALF_UP)
                : BigDecimal.ZERO;

        BigDecimal recurringTotal = safeExpenses.stream()
                .filter(Expense::isRecurring)
                .map(MonthlyReportInsightBuilder::safeExpenseAmount)
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        Expense highestExpense = safeExpenses.stream()
                .min(EXPENSE_AMOUNT_DESC)
                .orElse(null);
        BigDecimal highestExpenseAmount = highestExpense != null ? safeExpenseAmount(highestExpense) : BigDecimal.ZERO;
        String highestExpenseDescription = highestExpense != null && highestExpense.getDescription() != null
                ? highestExpense.getDescription() : "None";

        List<MonthlyReportDto.CategoryReportDto> categoryBreakdown =
                buildCategoryBreakdown(safeExpenses, reimbursements);

        Map<String, BigDecimal> categorySums = new HashMap<>();
        for (MonthlyReportDto.CategoryReportDto entry : categoryBreakdown) {
            categorySums.put(entry.categoryName(), entry.totalAmount());
        }

        List<MonthlyReportDto.BudgetReportDto> budgetStatuses = buildBudgetStatuses(safeBudgets, categorySums);
        int withinBudgetCount = (int) budgetStatuses.stream().filter(b -> !b.isExceeded()).count();
        int budgetHealthScore = safeBudgets.isEmpty()
                ? 100
                : (int) Math.round(((double) withinBudgetCount / safeBudgets.size()) * 100.0);

        List<ExpenseDto> topExpenses = safeExpenses.stream()
                .sorted(EXPENSE_AMOUNT_DESC)
                .limit(5)
                .map(ExpenseMapper::toDto)
                .toList();

        List<IncomeDto> incomeDtos = safeIncomes.stream()
                .sorted(INCOME_DATE_DESC)
                .map(IncomeMapper::toDto)
                .toList();

        List<SavingsGoalDto> goalDtos = safeGoals.stream()
                .map(SavingsGoalMapper::toDto)
                .toList();

        String userCurrency = user != null && user.getCurrency() != null && !user.getCurrency().isBlank()
                ? user.getCurrency() : "INR";
        String monthName = Month.of(month).getDisplayName(TextStyle.FULL, Locale.ENGLISH);
        List<String> insights = buildInsights(
                monthName, userCurrency, totalIncome, netCashFlow, savingsRate,
                totalOutflow, grossOutflow, totalReimbursed, categoryBreakdown,
                budgetStatuses, safeBudgets, safeGoals, earned, safeExpenses);

        String period = monthName + " " + year;

        return new MonthlyReportDto(
                period,
                year,
                month,
                totalOutflow,
                totalIncome,
                netCashFlow,
                savingsRate,
                userCurrency,
                safeExpenses.size(),
                dailyAverage,
                highestExpenseAmount,
                highestExpenseDescription,
                recurringTotal,
                insights,
                budgetHealthScore,
                categoryBreakdown,
                budgetStatuses,
                topExpenses,
                incomeDtos,
                goalDtos,
                totalReimbursed
        );
    }

    private static BigDecimal safeExpenseAmount(Expense expense) {
        return expense != null && expense.getAmount() != null ? expense.getAmount() : BigDecimal.ZERO;
    }

    private static BigDecimal safeIncomeAmount(Income income) {
        return income != null && income.getAmount() != null ? income.getAmount() : BigDecimal.ZERO;
    }

    private static String safeCategoryName(Expense expense, String fallback) {
        if (expense != null && expense.getCategory() != null
                && expense.getCategory().getName() != null && !expense.getCategory().getName().isBlank()) {
            return expense.getCategory().getName();
        }
        return fallback;
    }

    private double calculateSavingsRate(BigDecimal totalIncome, BigDecimal netCashFlow) {
        if (totalIncome.compareTo(BigDecimal.ZERO) <= 0) {
            return 0.0;
        }
        return netCashFlow.multiply(HUNDRED)
                .divide(totalIncome, 1, RoundingMode.HALF_UP)
                .doubleValue();
    }

    private List<MonthlyReportDto.CategoryReportDto> buildCategoryBreakdown(
            List<Expense> expenses,
            List<Income> reimbursements) {
        Map<String, BigDecimal> categorySums = new HashMap<>();
        Map<Long, String> categoryIdToName = new HashMap<>();
        for (Expense expense : expenses) {
            String categoryName = safeCategoryName(expense, "Uncategorized");
            categorySums.merge(categoryName, safeExpenseAmount(expense), BigDecimal::add);
            if (expense.getCategory() != null && expense.getCategory().getId() != null) {
                categoryIdToName.putIfAbsent(expense.getCategory().getId(), categoryName);
            }
        }

        for (Income reimbursement : reimbursements) {
            Long reimbursedCategoryId = reimbursement.getReimbursedCategoryId();
            if (reimbursedCategoryId == null) {
                continue;
            }
            String matchedCategory = categoryIdToName.get(reimbursedCategoryId);
            if (matchedCategory != null) {
                BigDecimal offset = safeIncomeAmount(reimbursement);
                categorySums.computeIfPresent(matchedCategory,
                        (_, sum) -> sum.subtract(offset).max(BigDecimal.ZERO));
            }
        }

        BigDecimal totalAmount = categorySums.values().stream().reduce(BigDecimal.ZERO, BigDecimal::add);
        boolean hasTotal = totalAmount.compareTo(BigDecimal.ZERO) > 0;
        List<MonthlyReportDto.CategoryReportDto> categoryBreakdown = new ArrayList<>(categorySums.size());
        for (Map.Entry<String, BigDecimal> entry : categorySums.entrySet()) {
            double pct = hasTotal
                    ? entry.getValue().multiply(HUNDRED).divide(totalAmount, 1, RoundingMode.HALF_UP).doubleValue()
                    : 0.0;
            categoryBreakdown.add(new MonthlyReportDto.CategoryReportDto(
                    entry.getKey(),
                    entry.getValue(),
                    pct
            ));
        }
        categoryBreakdown.sort(Comparator
                .comparing(MonthlyReportDto.CategoryReportDto::totalAmount, Comparator.reverseOrder())
                .thenComparing(MonthlyReportDto.CategoryReportDto::categoryName));
        return categoryBreakdown;
    }

    private List<MonthlyReportDto.BudgetReportDto> buildBudgetStatuses(
            List<Budget> budgets,
            Map<String, BigDecimal> categorySums) {
        List<MonthlyReportDto.BudgetReportDto> budgetStatuses = new ArrayList<>(budgets.size());
        for (Budget budget : budgets) {
            String categoryName = budget.getCategory() != null
                    && budget.getCategory().getName() != null
                    && !budget.getCategory().getName().isBlank()
                    ? budget.getCategory().getName() : "General";
            BigDecimal spent = categorySums.getOrDefault(categoryName, BigDecimal.ZERO);
            BigDecimal limit = budget.getLimitAmount() != null ? budget.getLimitAmount() : BigDecimal.ZERO;
            double pct = limit.compareTo(BigDecimal.ZERO) > 0
                    ? spent.multiply(HUNDRED).divide(limit, 1, RoundingMode.HALF_UP).doubleValue()
                    : 0.0;
            budgetStatuses.add(new MonthlyReportDto.BudgetReportDto(
                    categoryName,
                    limit,
                    spent,
                    pct
            ));
        }
        budgetStatuses.sort(Comparator
                .comparingDouble(MonthlyReportDto.BudgetReportDto::usagePercentage).reversed()
                .thenComparing(MonthlyReportDto.BudgetReportDto::categoryName));
        return budgetStatuses;
    }

    private List<String> buildInsights(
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
                .filter(MonthlyReportInsightBuilder::isEssentialExpense)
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
        String cat = safeCategoryName(expense, "").toLowerCase(Locale.ROOT);
        return !cat.isEmpty() && ESSENTIAL_KEYWORDS.stream().anyMatch(cat::contains);
    }
}
