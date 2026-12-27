package com.example.expensetracker.domain.expense.service.core;

import com.example.expensetracker.domain.expense.model.Category;
import com.example.expensetracker.domain.expense.model.Expense;
import com.example.expensetracker.domain.expense.repository.CategoryRepository;
import com.example.expensetracker.domain.expense.repository.ExpenseRepository;
import com.example.expensetracker.domain.user.model.User;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Concrete implementation of {@link ExpenseService} providing business logic
 * for creating, retrieving, updating, deleting, and querying expense records.
 *
 * <p>Decouples validation into {@link ExpenseValidator} and partial update application
 * into {@link ExpensePatchApplier} to fulfill SRP.</p>
 *
 * @author Yogeshwaran
 * @version 1.2
 */
@Slf4j
@Service
@Transactional(readOnly = true)
public class ExpenseServiceImpl implements ExpenseService {

    private final ExpenseRepository expenseRepository;
    private final ExpenseValidator expenseValidator;

    @Autowired
    public ExpenseServiceImpl(ExpenseRepository expenseRepository,
                              CategoryRepository categoryRepository,
                              @Autowired(required = false) ExpenseValidator expenseValidator) {
        this.expenseRepository = Objects.requireNonNull(expenseRepository, "expenseRepository must not be null");
        this.expenseValidator = (expenseValidator != null)
                ? expenseValidator
                : new ExpenseValidator(categoryRepository);
    }

    public ExpenseServiceImpl(ExpenseRepository expenseRepository, CategoryRepository categoryRepository) {
        this(expenseRepository, categoryRepository, null);
    }

    @Override
    @Transactional
    public Expense createExpense(Expense expense, User user) {
        expenseValidator.validateUser(user);
        expenseValidator.validateExpenseBasic(expense, user.getId());

        if (expense.getDescription() != null) {
            expense.setDescription(expense.getDescription().trim());
        }

        log.info("Creating expense for userId={}: amount={}, date={}, categoryId={}",
                user.getId(), expense.getAmount(), expense.getExpenseDate(),
                expense.getCategory() != null ? expense.getCategory().getId() : null);

        if (expense.getCategory() != null && expense.getCategory().getId() != null) {
            Category category = expenseValidator.resolveAndValidateCategory(
                    expense.getCategory().getId(), user.getId());
            expense.setCategory(category);
        }

        expense.setUser(user);
        Expense saved = expenseRepository.save(expense);
        log.info("Saved expense id={} for userId={}", saved.getId(), user.getId());
        return saved;
    }

    @Override
    @Transactional
    public List<Expense> createExpenses(List<Expense> expenses, User user) {
        expenseValidator.validateUser(user);
        if (expenses == null || expenses.isEmpty()) {
            return Collections.emptyList();
        }
        Map<Long, Category> categoryCache = new HashMap<>();
        expenseValidator.validateBatch(expenses, user, categoryCache);

        List<Expense> saved = expenseRepository.saveAll(expenses);
        log.info("Batch saved {} expenses for userId={}", saved.size(), user.getId());
        return saved;
    }

    @Override
    public List<Expense> getUserExpenses(User user) {
        expenseValidator.validateUser(user);
        log.debug("Loading expenses from DB for userId={}", user.getId());
        List<Expense> expenses = expenseRepository.findByUser(user);
        if (expenses == null) {
            return List.of();
        }
        log.debug("Loaded {} expense records for userId={}", expenses.size(), user.getId());
        return expenses;
    }

    @Override
    public Page<Expense> getUserExpenses(User user, Pageable pageable) {
        expenseValidator.validateUser(user);
        return expenseRepository.findByUserWithCategory(user, pageable);
    }

    @Override
    public List<Expense> getUserExpensesByDateRange(User user, LocalDate startDate, LocalDate endDate) {
        expenseValidator.validateUser(user);
        if (startDate != null && endDate != null) {
            if (startDate.isAfter(endDate)) {
                throw new IllegalArgumentException("Start date cannot be after end date");
            }
            return expenseRepository.findByUserAndExpenseDateBetween(user, startDate, endDate);
        } else if (startDate != null) {
            return expenseRepository.findByUserAndExpenseDateGreaterThanEqual(user, startDate);
        } else if (endDate != null) {
            return expenseRepository.findByUserAndExpenseDateLessThanEqual(user, endDate);
        }
        return expenseRepository.findByUser(user);
    }

    @Override
    public Optional<Expense> getExpenseById(Long expenseId, User user) {
        expenseValidator.validateUser(user);
        if (expenseId == null) {
            return Optional.empty();
        }
        return expenseRepository.findByIdAndUser(expenseId, user);
    }

    @Override
    public BigDecimal getTotalExpensesByUser(User user) {
        expenseValidator.validateUser(user);
        BigDecimal total = expenseRepository.sumTotalExpensesAmountByUser(user);
        return total != null ? total : BigDecimal.ZERO;
    }

    @Override
    public long getExpenseCountByUser(User user) {
        expenseValidator.validateUser(user);
        return expenseRepository.countByUser(user);
    }

    @Override
    @Transactional
    public void deleteExpense(Long expenseId, User user) {
        if (expenseId == null) {
            throw new IllegalArgumentException("Expense ID cannot be null");
        }
        expenseValidator.validateUser(user);
        log.info("Deleting expense id={} for userId={}", expenseId, user.getId());
        Expense expense = expenseRepository.findById(expenseId)
                .orElseThrow(() -> new IllegalArgumentException("Expense not found"));

        if (expense.getUser() == null || !Objects.equals(expense.getUser().getId(), user.getId())) {
            log.warn("Ownership mismatch: expense id={} does not belong to userId={}", expenseId, user.getId());
            throw new IllegalArgumentException("Expense does not belong to this user");
        }

        expenseRepository.delete(expense);
        log.info("Deleted expense id={} for userId={}", expenseId, user.getId());
    }

    @Override
    @Transactional
    public Expense updateExpense(Long expenseId, Expense expenseUpdates, User user) {
        if (expenseId == null) {
            throw new IllegalArgumentException("Expense ID cannot be null");
        }
        expenseValidator.validateUser(user);
        if (expenseUpdates == null) {
            throw new IllegalArgumentException("Expense updates cannot be null");
        }
        if (expenseUpdates.getAmount() != null && expenseUpdates.getAmount().compareTo(BigDecimal.ZERO) <= 0) {
            throw new IllegalArgumentException("Expense amount must be greater than zero");
        }
        log.info("Updating expense id={} for userId={}", expenseId, user.getId());
        Expense existing = expenseRepository.findById(expenseId)
                .orElseThrow(() -> new IllegalArgumentException("Expense not found"));

        expenseValidator.validateOwnership(existing, user.getId());
        ExpensePatchApplier.applyUpdates(existing, expenseUpdates, user.getId(), expenseValidator);

        Expense updated = expenseRepository.save(existing);
        log.info("Expense id={} updated successfully for userId={}", updated.getId(), user.getId());
        return updated;
    }
}
