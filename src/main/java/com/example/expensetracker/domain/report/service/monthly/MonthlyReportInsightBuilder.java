package com.example.expensetracker.domain.report.service.monthly;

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
import com.example.expensetracker.domain.report.dto.MonthlyReportDto;
import com.example.expensetracker.domain.user.model.User;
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
import org.springframework.stereotype.Component;

/**
 * Pure domain calculator responsible for aggregating monthly transactions,
 * budget utilization, and savings milestones into a {@link MonthlyReportDto}.
 * Narrative insight generation is delegated to {@link MonthlyReportNarrativeGenerator} (SRP).
 */
@Component
public class MonthlyReportInsightBuilder {

    private static final BigDecimal HUNDRED = BigDecimal.valueOf(100);

    private static final Comparator<Expense> EXPENSE_AMOUNT_DESC = Comparator
            .comparing(MonthlyReportInsightBuilder::safeExpenseAmount, Comparator.reverseOrder())
            .thenComparing(Expense::getExpenseDate, Comparator.nullsLast(Comparator.reverseOrder()))
            .thenComparing(Expense::getId, Comparator.nullsLast(Comparator.reverseOrder()));

    private static final Comparator<Income> INCOME_DATE_DESC = Comparator
            .comparing(Income::getIncomeDate, Comparator.nullsLast(Comparator.reverseOrder()))
            .thenComparing(Income::getId, Comparator.nullsLast(Comparator.reverseOrder()));

    /** Computes a full monthly report DTO and narrative insights from already-loaded domain records. */
    public MonthlyReportDto buildReport(
            User user,
            int year,
            int month,
            List<Expense> expenses,
            List<Income> incomes,
            List<SavingsGoal> savingsGoals,
            List<Budget> budgets) {
        LocalDate startDate = LocalDate.of(year, month, 1);

        List<Expense> safeExpenses = expenses == null ? List.of() : expenses.stream().filter(Objects::nonNull).toList();
        List<Income> safeIncomes = incomes == null ? List.of() : incomes.stream().filter(Objects::nonNull).toList();
        List<SavingsGoal> safeGoals = savingsGoals == null ? List.of() : savingsGoals.stream().filter(Objects::nonNull).toList();
        List<Budget> safeBudgets = budgets == null ? List.of() : budgets.stream().filter(Objects::nonNull).toList();

        List<Income> reimbursements = safeIncomes.stream().filter(IncomeRules::offsetsExpenses).toList();
        List<Income> earned = safeIncomes.stream().filter(IncomeRules::countsTowardIncome).toList();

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

        Expense highestExpense = safeExpenses.stream().min(EXPENSE_AMOUNT_DESC).orElse(null);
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
                .sorted(EXPENSE_AMOUNT_DESC).limit(5).map(ExpenseMapper::toDto).toList();
        List<IncomeDto> incomeDtos = safeIncomes.stream()
                .sorted(INCOME_DATE_DESC).map(IncomeMapper::toDto).toList();
        List<SavingsGoalDto> goalDtos = safeGoals.stream()
                .map(SavingsGoalMapper::toDto).toList();

        String userCurrency = user != null && user.getCurrency() != null && !user.getCurrency().isBlank()
                ? user.getCurrency() : "INR";
        String monthName = Month.of(month).getDisplayName(TextStyle.FULL, Locale.ENGLISH);
        List<String> insights = MonthlyReportNarrativeGenerator.buildInsights(
                monthName, userCurrency, totalIncome, netCashFlow, savingsRate,
                totalOutflow, grossOutflow, totalReimbursed, categoryBreakdown,
                budgetStatuses, safeBudgets, safeGoals, earned, safeExpenses);

        return new MonthlyReportDto(
                monthName + " " + year, year, month, totalOutflow, totalIncome, netCashFlow,
                savingsRate, userCurrency, safeExpenses.size(), dailyAverage,
                highestExpenseAmount, highestExpenseDescription, recurringTotal, insights,
                budgetHealthScore, categoryBreakdown, budgetStatuses, topExpenses,
                incomeDtos, goalDtos, totalReimbursed);
    }

    static BigDecimal safeExpenseAmount(Expense expense) {
        return expense != null && expense.getAmount() != null ? expense.getAmount() : BigDecimal.ZERO;
    }

    static BigDecimal safeIncomeAmount(Income income) {
        return income != null && income.getAmount() != null ? income.getAmount() : BigDecimal.ZERO;
    }

    static String safeCategoryName(Expense expense, String fallback) {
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
            categoryBreakdown.add(new MonthlyReportDto.CategoryReportDto(entry.getKey(), entry.getValue(), pct));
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
            budgetStatuses.add(new MonthlyReportDto.BudgetReportDto(categoryName, limit, spent, pct));
        }
        budgetStatuses.sort(Comparator
                .comparingDouble(MonthlyReportDto.BudgetReportDto::usagePercentage).reversed()
                .thenComparing(MonthlyReportDto.BudgetReportDto::categoryName));
        return budgetStatuses;
    }
}
