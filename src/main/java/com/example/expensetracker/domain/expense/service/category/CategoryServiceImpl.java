package com.example.expensetracker.domain.expense.service.category;

import com.example.expensetracker.domain.expense.model.Category;
import com.example.expensetracker.domain.expense.repository.CategoryRepository;
import com.example.expensetracker.domain.expense.repository.ExpenseRepository;
import com.example.expensetracker.domain.expense.repository.RecurringExpenseRepository;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Concrete implementation of {@link CategoryService} that provides
 * business logic for managing expense categories.
 *
 * <p>Key rules enforced in this implementation:</p>
 * <ul>
 *   <li>Category names must be unique per user (case-insensitively).</li>
 *   <li>Global categories are identified by a {@code null} user reference and
 *       cannot be deleted by users.</li>
 * </ul>
 *
 * @author Yogeshwaran
 * @version 1.1
 * @see CategoryService
 * @see CategoryRepository
 */
@Slf4j
@Service
@Transactional(readOnly = true)
public class CategoryServiceImpl implements CategoryService {

    /** Executes {@code canonicalKey} (canonical key). */
    public static String canonicalKey(String name) {
        return CategoryCanonicalizer.canonicalKey(name);
    }

    private final CategoryRepository categoryRepository;
    private final ExpenseRepository expenseRepository;
    private final RecurringExpenseRepository recurringExpenseRepository;
    private final List<CategoryUsageChecker> usageCheckers;

    @Autowired
    public CategoryServiceImpl(
            CategoryRepository categoryRepository,
            ExpenseRepository expenseRepository,
            RecurringExpenseRepository recurringExpenseRepository,
            @Autowired(required = false) List<CategoryUsageChecker> usageCheckers) {
        this.categoryRepository = Objects.requireNonNull(categoryRepository, "categoryRepository must not be null");
        this.expenseRepository = Objects.requireNonNull(expenseRepository, "expenseRepository must not be null");
        this.recurringExpenseRepository = Objects.requireNonNull(recurringExpenseRepository, "recurringExpenseRepository must not be null");
        this.usageCheckers = usageCheckers != null
                ? usageCheckers.stream().filter(Objects::nonNull).toList()
                : Collections.emptyList();
    }

    @Override
    @Transactional
    @CacheEvict(value = "userCategories", key = "#user.id", condition = "#user != null && #user.id != null")
    public Category createCategory(String name, User user) {
        validateUser(user);
        if (name == null || name.isBlank()) {
            log.warn("Rejected category creation with blank name for userId={}", user.getId());
            throw new IllegalArgumentException("Category name cannot be blank");
        }

        String trimmedName = name.trim();
        String safeName = LoggingUtils.sanitize(trimmedName);
        log.info("Creating category '{}' for userId={}", safeName, user.getId());
        if (categoryRepository.existsByNameAndUser(trimmedName, user)
                || categoryRepository.findByUserAndNameIgnoreCase(user, trimmedName).isPresent()) {
            log.warn("Duplicate category creation attempt: '{}' already exists for userId={}",
                    safeName, user.getId());
            throw new IllegalArgumentException(
                    "Category '" + trimmedName + "' already exists for this user"
            );
        }

        Category category = new Category();
        category.setName(trimmedName);
        category.setUser(user);

        // DB-level unique constraint (uk_category_user_name) guards concurrent inserts -> 409.
        Category saved = categoryRepository.save(category);
        log.info("Saved category '{}' with id={} for userId={}", safeName, saved.getId(), user.getId());
        return saved;
    }

    @Override
    @Cacheable(value = "userCategories", key = "#user.id", condition = "#user != null && #user.id != null")
    public List<Category> getUserCategories(User user) {
        validateUser(user);
        log.debug("Loading categories for userId={}", user.getId());
        List<Category> userRaw = categoryRepository.findByUser(user);
        List<Category> globalsRaw = categoryRepository.findByUserIsNull();
        Set<String> globalKeys = new HashSet<>();
        if (globalsRaw != null) {
            for (Category g : globalsRaw) {
                if (g != null && g.getName() != null) {
                    globalKeys.add(canonicalKey(g.getName()));
                }
            }
        }
        List<Category> dedupedUser = CategoryCanonicalizer.dedupeByName(userRaw, true);
        List<Category> categories = globalKeys.isEmpty()
                ? dedupedUser
                : dedupedUser.stream()
                        .filter(c -> c != null && c.getName() != null && !globalKeys.contains(canonicalKey(c.getName())))
                        .toList();
        log.debug("Loaded {} categories for userId={}", categories.size(), user.getId());
        return categories;
    }

    @Override
    @Cacheable(value = "globalCategories")
    public List<Category> getGlobalCategories() {
        log.debug("Loading global categories");
        List<Category> globals = CategoryCanonicalizer.dedupeByName(categoryRepository.findByUserIsNull(), true);
        log.debug("Loaded {} global categories", globals.size());
        return globals;
    }

    @Override
    public Category getCategoryById(Long categoryId) {
        if (categoryId == null) {
            throw new IllegalArgumentException("Category ID cannot be null");
        }
        return categoryRepository.findById(categoryId)
                .orElseThrow(() -> new IllegalArgumentException("Category not found"));
    }

    @Override
    @Transactional
    @CacheEvict(value = "userCategories", key = "#user.id", condition = "#user != null && #user.id != null")
    public void deleteCategory(Long categoryId, User user) {
        if (categoryId == null) {
            throw new IllegalArgumentException("Category ID cannot be null");
        }
        validateUser(user);
        log.info("Deleting category id={} for userId={}", categoryId, user.getId());
        Category category = categoryRepository.findById(categoryId)
                .orElseThrow(() -> new IllegalArgumentException("Category not found"));

        if (category.getUser() == null) {
            log.warn("Attempt to delete global category id={}", categoryId);
            throw new IllegalArgumentException("Global categories cannot be deleted");
        }
        if (!Objects.equals(category.getUser().getId(), user.getId())) {
            log.warn("Ownership mismatch: category id={} does not belong to userId={}", categoryId, user.getId());
            throw new IllegalArgumentException("Category not found");
        }
        boolean referencedExternally = usageCheckers.stream()
                .anyMatch(checker -> checker.isCategoryInUse(categoryId));
        if (expenseRepository.existsByCategory_Id(categoryId)
                || recurringExpenseRepository.existsByCategory_Id(categoryId)
                || referencedExternally) {
            log.warn("Category id={} cannot be deleted because it is still referenced "
                    + "by expenses, recurring expenses, or budgets", categoryId);
            throw new IllegalStateException(
                    "Category '" + category.getName() + "' is still used by expenses, subscriptions, or budgets and can't be deleted");
        }

        categoryRepository.delete(category);
        log.info("Category id={} deleted successfully for userId={}", categoryId, user.getId());
    }

    private void validateUser(User user) {
        if (user == null || user.getId() == null) {
            log.warn("Rejected category operation with null user context");
            throw new IllegalArgumentException("User must be specified");
        }
    }
}
