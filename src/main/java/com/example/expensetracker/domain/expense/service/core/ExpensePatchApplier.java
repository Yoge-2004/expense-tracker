package com.example.expensetracker.domain.expense.service.core;

import com.example.expensetracker.domain.expense.model.Category;
import com.example.expensetracker.domain.expense.model.Expense;
import java.math.BigDecimal;

/**
 * Stateless helper applying validated partial field updates onto a persisted {@link Expense} entity (SRP).
 */
final class ExpensePatchApplier {

    private ExpensePatchApplier() {
    }

    static void applyUpdates(
            Expense existing,
            Expense expenseUpdates,
            Long userId,
            ExpenseValidator expenseValidator) {
        if (expenseUpdates.getAmount() != null && expenseUpdates.getAmount().compareTo(BigDecimal.ZERO) <= 0) {
            throw new IllegalArgumentException("Expense amount must be greater than zero");
        }
        if (expenseUpdates.getDescription() != null) {
            if (expenseUpdates.getDescription().isBlank()) {
                throw new IllegalArgumentException("Expense description cannot be blank");
            }
            existing.setDescription(expenseUpdates.getDescription().trim());
        }
        if (expenseUpdates.getAmount() != null) {
            existing.setAmount(expenseUpdates.getAmount());
        }
        if (expenseUpdates.getExpenseDate() != null) {
            existing.setExpenseDate(expenseUpdates.getExpenseDate());
        }
        if (expenseUpdates.getCategory() != null) {
            if (expenseUpdates.getCategory().getId() != null) {
                Category category = expenseValidator.resolveAndValidateCategory(
                        expenseUpdates.getCategory().getId(), userId);
                existing.setCategory(category);
            } else {
                existing.setCategory(null);
            }
        }
        if (expenseUpdates.getRecurringUpdate() != null) {
            existing.setRecurring(expenseUpdates.getRecurringUpdate());
        }
    }
}
