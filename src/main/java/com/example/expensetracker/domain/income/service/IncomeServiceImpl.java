package com.example.expensetracker.domain.income.service;

import com.example.expensetracker.domain.expense.model.Expense;
import com.example.expensetracker.domain.expense.repository.ExpenseRepository;
import com.example.expensetracker.domain.income.dto.CashFlowSummaryDto;
import com.example.expensetracker.domain.income.dto.IncomeDto;
import com.example.expensetracker.domain.income.dto.IncomeRequest;
import com.example.expensetracker.domain.income.mapper.IncomeMapper;
import com.example.expensetracker.domain.income.mapper.IncomeRules;
import com.example.expensetracker.domain.income.model.Income;
import com.example.expensetracker.domain.income.repository.IncomeRepository;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Objects;
import lombok.extern.slf4j.Slf4j;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Implementation of {@link IncomeService} managing income persistence, ownership validation,
 * in-memory caching, and cash flow analysis.
 *
 * @author Yogeshwaran
 */
@Slf4j
@Service
@Transactional(readOnly = true)
public class IncomeServiceImpl implements IncomeService {

    private static final BigDecimal ONE_HUNDRED = BigDecimal.valueOf(100);

    private final IncomeRepository incomeRepository;
    private final ExpenseRepository expenseRepository;

    public IncomeServiceImpl(IncomeRepository incomeRepository, ExpenseRepository expenseRepository) {
        this.incomeRepository = Objects.requireNonNull(incomeRepository, "incomeRepository must not be null");
        this.expenseRepository = Objects.requireNonNull(expenseRepository, "expenseRepository must not be null");
    }

    @Override
    @Transactional
    @CacheEvict(value = "userIncomes", key = "#user.id", condition = "#user != null && #user.id != null")
    public IncomeDto createIncome(IncomeRequest request, User user) {
        validateUser(user);
        Income income = prepareIncomeEntity(request, user);
        log.info("Creating income record for userId={}: amount={}, source={}",
                user.getId(), request.amount(), LoggingUtils.sanitize(request.source()));
        Income saved = incomeRepository.save(income);
        log.info("Income record created with id={} for userId={}", saved.getId(), user.getId());
        return IncomeMapper.toDto(saved);
    }

    @Override
    @Transactional
    @CacheEvict(value = "userIncomes", key = "#user.id", condition = "#user != null && #user.id != null")
    public List<IncomeDto> createIncomes(List<IncomeRequest> requests, User user) {
        validateUser(user);
        if (requests == null || requests.isEmpty()) {
            return Collections.emptyList();
        }
        List<Income> entities = new ArrayList<>(requests.size());
        for (IncomeRequest request : requests) {
            entities.add(prepareIncomeEntity(request, user));
        }
        List<Income> saved = incomeRepository.saveAll(entities);
        log.info("Batch created {} income records for userId={}", saved.size(), user.getId());
        return saved.stream().map(IncomeMapper::toDto).toList();
    }

    @Override
    @Cacheable(value = "userIncomes", key = "#user.id", condition = "#user != null && #user.id != null")
    public List<IncomeDto> getUserIncomes(User user) {
        validateUser(user);
        log.debug("Retrieving user incomes for userId={}", user.getId());
        List<Income> raw = incomeRepository.findByUser(user);
        List<IncomeDto> list = (raw == null ? List.<Income>of() : raw)
                .stream()
                .map(IncomeMapper::toDto)
                .toList();
        log.debug("Loaded {} income records for userId={}", list.size(), user.getId());
        return list;
    }

    @Override
    @Transactional
    @CacheEvict(value = "userIncomes", key = "#user.id", condition = "#user != null && #user.id != null")
    public IncomeDto updateIncome(Long incomeId, IncomeRequest request, User user) {
        if (incomeId == null) {
            throw new IllegalArgumentException("Income ID cannot be null");
        }
        validateUser(user);
        if (request == null) {
            throw new IllegalArgumentException("Income request cannot be null");
        }
        if (request.amount() != null && request.amount().compareTo(BigDecimal.ZERO) <= 0) {
            throw new IllegalArgumentException("Income amount must be greater than zero");
        }
        log.info("Updating income id={} for userId={}", incomeId, user.getId());
        Income existing = incomeRepository.findById(incomeId)
                .orElseThrow(() -> new IllegalArgumentException("Income not found"));

        verifyOwnership(existing, user, "update");
        IncomeRecurrenceSupport.applyUpdateFields(existing, request);

        Income saved = incomeRepository.save(existing);
        log.info("Income id={} updated successfully for userId={}", saved.getId(), user.getId());
        return IncomeMapper.toDto(saved);
    }

    @Override
    @Transactional
    @CacheEvict(value = "userIncomes", key = "#user.id", condition = "#user != null && #user.id != null")
    public void deleteIncome(Long incomeId, User user) {
        if (incomeId == null) {
            throw new IllegalArgumentException("Income ID cannot be null");
        }
        validateUser(user);
        log.info("Deleting income id={} for userId={}", incomeId, user.getId());
        Income existing = incomeRepository.findById(incomeId)
                .orElseThrow(() -> new IllegalArgumentException("Income not found"));

        verifyOwnership(existing, user, "delete");
        incomeRepository.delete(existing);
        log.info("Income id={} deleted successfully for userId={}", incomeId, user.getId());
    }

    @Override
    public CashFlowSummaryDto getCashFlowSummary(User user, int year, int month) {
        validateUser(user);
        if (month < 1 || month > 12) {
            throw new IllegalArgumentException("Month must be between 1 and 12 (got " + month + ")");
        }
        if (year < 1900 || year > 2100) {
            throw new IllegalArgumentException("Year must be between 1900 and 2100 (got " + year + ")");
        }
        log.info("Computing cash flow summary for userId={}, period={}-{}", user.getId(), year, month);
        LocalDate startDate = LocalDate.of(year, month, 1);
        LocalDate endDate = startDate.withDayOfMonth(startDate.lengthOfMonth());
        YearMonth targetMonth = YearMonth.of(year, month);

        LocalDate queryStart = startDate.minusMonths(IncomeRules.MAX_MONTH_SHIFT);
        LocalDate queryEnd = endDate.plusMonths(IncomeRules.MAX_MONTH_SHIFT);
        List<Income> rawIncomes = incomeRepository.findByUserAndIncomeDateBetween(user, queryStart, queryEnd);
        List<Income> incomes = (rawIncomes == null ? List.<Income>of() : rawIncomes).stream()
                .filter(Objects::nonNull)
                .filter(i -> targetMonth.equals(IncomeRules.effectiveMonth(i)))
                .toList();

        List<Expense> rawExpenses = expenseRepository.findByUserAndExpenseDateBetween(user, startDate, endDate);
        List<Expense> expenses = rawExpenses == null
                ? List.of()
                : rawExpenses.stream().filter(Objects::nonNull).toList();

        BigDecimal totalReimbursed = incomes.stream()
                .filter(IncomeRules::offsetsExpenses)
                .map(Income::getAmount)
                .filter(Objects::nonNull)
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        BigDecimal totalIncome = incomes.stream()
                .filter(IncomeRules::countsTowardIncome)
                .map(Income::getAmount)
                .filter(Objects::nonNull)
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        BigDecimal grossExpense = expenses.stream()
                .map(Expense::getAmount)
                .filter(Objects::nonNull)
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        BigDecimal totalExpense = grossExpense.subtract(totalReimbursed).max(BigDecimal.ZERO);
        BigDecimal netSavings = totalIncome.subtract(totalExpense);

        double savingsRate = totalIncome.compareTo(BigDecimal.ZERO) > 0
                ? netSavings.multiply(ONE_HUNDRED).divide(totalIncome, 1, RoundingMode.HALF_UP).doubleValue()
                : 0.0;

        log.debug("Computed cash flow for userId={}: totalIncome={}, totalExpense={}, netSavings={}, savingsRate={}%",
                user.getId(), totalIncome, totalExpense, netSavings, savingsRate);

        return new CashFlowSummaryDto(
                year, month, totalIncome, totalExpense, netSavings, savingsRate, incomes.size(), expenses.size());
    }

    private Income prepareIncomeEntity(IncomeRequest request, User user) {
        if (request == null) {
            log.warn("Rejected null income request for userId={}", user.getId());
            throw new IllegalArgumentException("Income request cannot be null");
        }
        if (request.amount() == null || request.amount().compareTo(BigDecimal.ZERO) <= 0) {
            log.warn("Rejected income creation with non-positive amount={} for userId={}",
                    request.amount(), user.getId());
            throw new IllegalArgumentException("Income amount must be greater than zero");
        }
        if (request.source() == null || request.source().isBlank()) {
            log.warn("Rejected income creation with blank source for userId={}", user.getId());
            throw new IllegalArgumentException("Income source must not be blank");
        }

        Income income = IncomeMapper.toEntity(request, user);
        IncomeRecurrenceSupport.applyCreateRecurrence(income);
        return income;
    }

    private void validateUser(User user) {
        if (user == null || user.getId() == null) {
            log.warn("Rejected income operation with null user context");
            throw new IllegalArgumentException("User must be specified");
        }
    }

    private void verifyOwnership(Income existing, User user, String action) {
        Long ownerId = existing.getUser() != null ? existing.getUser().getId() : null;
        if (!Objects.equals(ownerId, user.getId())) {
            log.warn("Ownership mismatch: income id={} belongs to userId={}, but {} requested by userId={}",
                    existing.getId(), ownerId, action, user.getId());
            throw new IllegalArgumentException("Income does not belong to this user");
        }
    }
}
