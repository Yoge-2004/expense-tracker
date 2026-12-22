package com.example.expensetracker.domain.expense.mapper;

import com.example.expensetracker.domain.expense.dto.ExpenseDto;
import com.example.expensetracker.domain.expense.dto.ExpenseRequest;
import com.example.expensetracker.domain.expense.dto.ExpenseUpdateRequest;
import com.example.expensetracker.domain.expense.model.Category;
import com.example.expensetracker.domain.expense.model.Expense;


/**
 * Utility class for mapping between {@link Expense} entity objects and
 * expense API DTOs ({@link ExpenseDto}, {@link ExpenseRequest}, {@link ExpenseUpdateRequest}).
 *
 * <p>This is a stateless utility class with only static methods.
 * Instantiation is prevented via a private constructor. It safely
 * handles the case where an expense has no associated category by
 * defaulting {@code categoryId} to {@code null} and {@code categoryName}
 * to {@code "Uncategorized"}.</p>
 *
 * @author Yogeshwaran
 * @version 1.1
 * @see Expense
 * @see ExpenseDto
 */
public final class ExpenseMapper {

    /**
     * Private constructor to prevent instantiation of this utility class.
     *
     * <p>All methods in this class are static and no instance is needed.</p>
     */
    private ExpenseMapper() {
        // prevent instantiation
    }

    /**
     * Builds a new {@link Expense} entity from a validated {@link ExpenseRequest}.
     *
     * @param request          the creation request payload
     * @param resolvedCategory an already-resolved {@link Category}, or {@code null} to attach a stub reference by ID
     * @return populated {@link Expense} entity ready for persistence
     */
    public static Expense toEntity(ExpenseRequest request, Category resolvedCategory) {
        Expense expense = new Expense();
        expense.setAmount(request.amount());
        expense.setDescription(request.description());
        expense.setExpenseDate(request.expenseDate());
        expense.setRecurring(Boolean.TRUE.equals(request.isRecurring()));
        if (resolvedCategory != null) {
            expense.setCategory(resolvedCategory);
        } else if (request.categoryId() != null) {
            Category stub = new Category();
            stub.setId(request.categoryId());
            expense.setCategory(stub);
        }
        return expense;
    }

    /**
     * Builds a partial-update {@link Expense} carrier from a validated {@link ExpenseUpdateRequest}.
     *
     * @param request          the partial update request payload
     * @param resolvedCategory an already-resolved and ownership-verified {@link Category}, or {@code null}
     * @return populated {@link Expense} update carrier
     */
    public static Expense toUpdateEntity(ExpenseUpdateRequest request, Category resolvedCategory) {
        Expense updates = new Expense();
        updates.setDescription(request.description());
        updates.setAmount(request.amount());
        updates.setExpenseDate(request.expenseDate());
        if (request.isRecurring() != null) {
            updates.setRecurring(request.isRecurring());
        }
        if (resolvedCategory != null) {
            updates.setCategory(resolvedCategory);
        }
        return updates;
    }

    /**
     * Converts an {@link Expense} entity to an {@link ExpenseDto}.
     *
     * <p>Maps the entity's core fields (id, amount, description, expenseDate)
     * along with category details if a category is associated. If the expense
     * has no category or the category proxy cannot be initialized,
     * {@code categoryId} will be {@code null} and {@code categoryName}
     * defaults to {@code "Uncategorized"} without throwing LazyInitializationException.</p>
     *
     * <p>Returns {@code null} safely if the provided expense is {@code null}.</p>
     *
     * @param expense the {@link Expense} entity to convert; may be {@code null}
     * @return the corresponding {@link ExpenseDto}, or {@code null} if input is {@code null}
     */
    public static ExpenseDto toDto(Expense expense) {
        if (expense == null) {
            return null;
        }

        Long categoryId = null;
        String categoryName = "Uncategorized";

        Category category = expense.getCategory();
        if (category != null) {
            try {
                categoryId = category.getId();
                if (category.getName() != null && !category.getName().isBlank()) {
                    categoryName = category.getName();
                }
            } catch (Exception _) {
                try {
                    categoryId = category.getId();
                } catch (Exception _) {
                    categoryId = null;
                }
                categoryName = "Uncategorized";
            }
        }

        return new ExpenseDto(
                expense.getId(),
                expense.getAmount(),
                expense.getDescription(),
                expense.getExpenseDate(),
                categoryId,
                categoryName,
                null,
                null,
                expense.getCreatedAt(),
                expense.isRecurring()
        );
    }
}
