package com.example.expensetracker.domain.expense.service.category;

import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.cache.annotation.Caching;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import com.example.expensetracker.domain.expense.model.Category;
import com.example.expensetracker.domain.expense.repository.CategoryRepository;
import com.example.expensetracker.domain.expense.repository.ExpenseRepository;
import com.example.expensetracker.domain.expense.repository.RecurringExpenseRepository;
import com.example.expensetracker.domain.user.model.User;

/**
 * Concrete implementation of {@link CategoryService} that provides
 * business logic for managing expense categories.
 *
 * <p>This service interacts with {@link CategoryRepository} to perform
 * database operations for creating user-specific categories and retrieving
 * both user-owned and global (system-level) categories.</p>
 *
 * <p>Key rules enforced in this implementation:</p>
 * <ul>
 *   <li>Category names must be unique per user — if a user already has a category
 *       with the same name, an {@link IllegalArgumentException} is thrown.</li>
 *   <li>Global categories are identified by a {@code null} user reference and
 *       are retrieved separately from user-owned categories.</li>
 * </ul>
 *
 * @author Yogeshwaran
 * @version 1.0
 * @see CategoryService
 * @see CategoryRepository
 */
@Slf4j
@Service
@Transactional(readOnly = true)
public class CategoryServiceImpl implements CategoryService {

    /** Repository used for category persistence and querying. */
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
        this.categoryRepository = categoryRepository;
        this.expenseRepository = expenseRepository;
        this.recurringExpenseRepository = recurringExpenseRepository;
        this.usageCheckers = usageCheckers != null ? usageCheckers : Collections.emptyList();
    }

    /**
     * {@inheritDoc}
     *
     * <p>Before creating the category, checks whether a category with the same name
     * already exists for the specified user using
     * {@link CategoryRepository#existsByNameAndUser(String, User)}.
     * If a duplicate is found, an {@link IllegalArgumentException} is thrown
     * to enforce per-user uniqueness of category names.</p>
     *
     * <p>After a successful save, both the per-user cache and the global categories
     * cache are evicted to ensure freshness on the next fetch.</p>
     *
     * @param name the name of the new category; must not be blank
     * @param user the owner of the new category; must not be {@code null}
     * @return the saved {@link Category} entity with a generated ID
     * @throws IllegalArgumentException if a category with this name already exists for the user
     */
    @Override
    @Transactional
    @Caching(evict = {
        @CacheEvict(value = "userCategories", key = "#user.id"),
        @CacheEvict(value = "globalCategories", allEntries = true)
    })
    public Category createCategory(String name, User user) {
        if (user == null || user.getId() == null) {
            log.warn("Rejected category creation with null user context");
            throw new IllegalArgumentException("User must be specified");
        }
        if (name == null || name.isBlank()) {
            log.warn("Rejected category creation with blank name for userId={}", user.getId());
            throw new IllegalArgumentException("Category name cannot be blank");
        }

        String trimmedName = name.trim();
        log.info("Creating category '{}' for userId={}", trimmedName, user.getId());
        if (categoryRepository.existsByNameAndUser(trimmedName, user)
                || categoryRepository.findByUserAndNameIgnoreCase(user, trimmedName).isPresent()) {
            log.warn("Duplicate category creation attempt: '{}' already exists for userId={}",
                    trimmedName, user.getId());
            throw new IllegalArgumentException(
                    "Category '" + trimmedName + "' already exists for this user"
            );
        }

        Category category = new Category();
        category.setName(trimmedName);
        category.setUser(user);

        // CONCURRENCY NOTE: there is still a small TOCTOU window between existsByNameAndUser
        // and save(). The DB-level unique constraint (uk_category_user_name on Category) is
        // the source of truth — if two concurrent inserts slip through, the second one will
        // throw DataIntegrityViolationException. GlobalExceptionHandler maps that to 409.
        Category saved = categoryRepository.save(category);
        log.info("Saved category '{}' with id={} for userId={}", trimmedName, saved.getId(), user.getId());
        return saved;
    }

    private static final Map<String, String> GLOBAL_CANONICAL_ALIASES = Map.of(
            "food & dining", "food",
            "transportation", "transport",
            "utilities & services", "utilities",
            "entertainment & recreation", "entertainment",
            "healthcare & medical", "health",
            "shopping & retail", "shopping",
            "financial services", "finance"
    );

    /**
     * {@inheritDoc}
     *
     * <p>Result is cached in {@code userCategories} by {@code user.id}.
     * Cache is evicted whenever a category is created for this user.</p>
     *
     * @param user the {@link User} whose categories are to be retrieved
     * @return a list of user-owned {@link Category} entities; empty list if none exist
     */
    @Override
    @Cacheable(value = "userCategories", key = "#user.id")
    public List<Category> getUserCategories(User user) {
        if (user == null || user.getId() == null) {
            throw new IllegalArgumentException("User must be specified");
        }
        log.debug("Loading categories for userId={}", user.getId());
        List<Category> categories = dedupeByName(categoryRepository.findByUser(user), false);
        log.debug("Loaded {} categories for userId={}", categories.size(), user.getId());
        return categories;
    }

    /**
     * {@inheritDoc}
     *
     * <p>Global categories change infrequently; this result is cached in
     * {@code globalCategories}. The cache is evicted when any new category
     * is created (since global categories can only be seeded at startup).</p>
     *
     * @return a list of global {@link Category} entities; empty list if none are defined
     */
    @Override
    @Cacheable(value = "globalCategories")
    public List<Category> getGlobalCategories() {
        log.debug("Loading global categories");
        List<Category> globals = dedupeByName(categoryRepository.findByUserIsNull(), true);
        log.debug("Loaded {} global categories", globals.size());
        return globals;
    }

    private List<Category> dedupeByName(List<Category> categories, boolean collapseSemanticAliases) {
        if (categories == null || categories.isEmpty()) {
            return List.of();
        }
        List<Category> ordered = new ArrayList<>(categories);
        if (collapseSemanticAliases) {
            ordered.sort((a, b) -> {
                String na = a != null && a.getName() != null ? a.getName().trim().toLowerCase(Locale.ROOT) : "";
                String nb = b != null && b.getName() != null ? b.getName().trim().toLowerCase(Locale.ROOT) : "";
                int wa = GLOBAL_CANONICAL_ALIASES.containsKey(na) ? 1 : 0;
                int wb = GLOBAL_CANONICAL_ALIASES.containsKey(nb) ? 1 : 0;
                if (wa != wb) return Integer.compare(wa, wb);
                Long ia = a != null && a.getId() != null ? a.getId() : Long.MAX_VALUE;
                Long ib = b != null && b.getId() != null ? b.getId() : Long.MAX_VALUE;
                return Long.compare(ia, ib);
            });
        }
        Map<String, Category> unique = new LinkedHashMap<>();
        for (Category category : ordered) {
            if (category == null || category.getName() == null) {
                continue;
            }
            String normalized = category.getName().trim().toLowerCase(Locale.ROOT);
            String key = collapseSemanticAliases
                    ? GLOBAL_CANONICAL_ALIASES.getOrDefault(normalized, normalized)
                    : normalized;
            unique.putIfAbsent(key, category);
        }
        return new ArrayList<>(unique.values());
    }

    @Override
    public Category getCategoryById(Long categoryId) {
        if (categoryId == null) {
            throw new IllegalArgumentException("Category ID cannot be null");
        }
        return categoryRepository.findById(categoryId)
                .orElseThrow(() -> new IllegalArgumentException("Category not found"));
    }

    /**
     * {@inheritDoc}
     *
     * <p>Ownership and the global-category guard are checked before the usage
     * check, so a user attempting to delete someone else's category (or a
     * global one) gets a clear "not found/not yours" error rather than a
     * confusing "in use" message. Both {@link ExpenseRepository},
     * {@link RecurringExpenseRepository}, and registered {@link CategoryUsageChecker}
     * beans are checked before allowing deletion.</p>
     */
    @Override
    @Transactional
    @Caching(evict = {
        @CacheEvict(value = "userCategories", key = "#user.id"),
        @CacheEvict(value = "globalCategories", allEntries = true)
    })
    public void deleteCategory(Long categoryId, User user) {
        if (categoryId == null) {
            throw new IllegalArgumentException("Category ID cannot be null");
        }
        if (user == null || user.getId() == null) {
            throw new IllegalArgumentException("User must be specified");
        }
        log.info("Deleting category id={} for userId={}", categoryId, user.getId());
        Category category = categoryRepository.findById(categoryId)
                .orElseThrow(() -> new IllegalArgumentException("Category not found"));

        if (category.getUser() == null) {
            log.warn("Attempt to delete global category id={}", categoryId);
            throw new IllegalArgumentException("Global categories cannot be deleted");
        }
        if (!category.getUser().getId().equals(user.getId())) {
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
}
