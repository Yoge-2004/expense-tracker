package com.example.expensetracker.domain.budget.service;

import com.example.expensetracker.domain.budget.dto.BudgetStatusDto;
import com.example.expensetracker.domain.budget.model.Budget;
import com.example.expensetracker.domain.budget.model.BudgetPeriod;
import com.example.expensetracker.domain.expense.dto.CategorySpendSummary;
import com.example.expensetracker.domain.expense.repository.ExpenseRepository;
import com.example.expensetracker.domain.income.mapper.IncomeRules;
import com.example.expensetracker.domain.income.model.Income;
import com.example.expensetracker.domain.income.repository.IncomeRepository;
import com.example.expensetracker.domain.user.model.User;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.stream.Collectors;

/**
 * Pure calculator for per-budget spending status, reimbursement offsets, and utilization percentage
 * (SRP extraction from {@link BudgetServiceImpl}).
 */
final class BudgetStatusCalculator {

    private record DateRange(LocalDate start, LocalDate end) {}

    private BudgetStatusCalculator() {}

    static List<BudgetStatusDto> calculate(
            User user,
            List<Budget> budgets,
            LocalDate now,
            ExpenseRepository expenseRepository,
            IncomeRepository incomeRepository) {
        Map<DateRange, Map<Long, BigDecimal>> spendByRange = new HashMap<>();
        Map<DateRange, List<Income>> reimbursementCache = new HashMap<>();

        return budgets.stream().map(b -> {
            LocalDate[] window = BudgetPeriod.fromString(b.getPeriod()).calculateWindow(b, now);
            LocalDate periodStart = window[0];
            LocalDate periodEnd = window[1];

            Map<Long, BigDecimal> categoryTotals = spendByRange.computeIfAbsent(
                    new DateRange(periodStart, periodEnd),
                    r -> expenseRepository.sumAmountByCategoryForUserBetween(user, r.start(), r.end()).stream()
                            .collect(Collectors.toMap(
                                    CategorySpendSummary::categoryId,
                                    s -> s.totalAmount() != null ? s.totalAmount() : BigDecimal.ZERO,
                                    BigDecimal::add))
            );

            BigDecimal grossSpent = categoryTotals.getOrDefault(b.getCategory().getId(), BigDecimal.ZERO);

            DateRange reimbursementRange = new DateRange(
                    periodStart.minusMonths(IncomeRules.MAX_MONTH_SHIFT),
                    periodEnd.plusMonths(IncomeRules.MAX_MONTH_SHIFT)
            );
            List<Income> reimbursements = reimbursementCache.computeIfAbsent(
                    reimbursementRange,
                    r -> incomeRepository.findReimbursementsByUserAndIncomeDateBetween(user, r.start(), r.end())
            );

            BigDecimal reimbursed = reimbursements.stream()
                    .filter(i -> b.getCategory().getId().equals(i.getReimbursedCategoryId()))
                    .filter(i -> {
                        LocalDate counted = IncomeRules.effectiveDate(i);
                        return counted != null && !counted.isBefore(periodStart) && !counted.isAfter(periodEnd);
                    })
                    .map(Income::getAmount)
                    .filter(Objects::nonNull)
                    .reduce(BigDecimal.ZERO, BigDecimal::add);

            BigDecimal spent = grossSpent.subtract(reimbursed).max(BigDecimal.ZERO);
            BigDecimal limit = b.getLimitAmount() != null ? b.getLimitAmount() : BigDecimal.ZERO;
            double pct = limit.compareTo(BigDecimal.ZERO) > 0
                    ? spent.multiply(BigDecimal.valueOf(100))
                            .divide(limit, 4, RoundingMode.HALF_UP)
                            .doubleValue()
                    : 0.0;

            return new BudgetStatusDto(
                    b.getId(),
                    b.getCategory().getId(),
                    b.getCategory().getName(),
                    b.getLimitAmount(),
                    spent,
                    pct,
                    b.getPeriod() != null ? b.getPeriod() : "MONTHLY",
                    b.getIntervalDays(),
                    periodStart,
                    periodEnd
            );
        }).toList();
    }
}
