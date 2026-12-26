package com.example.expensetracker.domain.expense.service.category;

import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;

import com.example.expensetracker.domain.expense.model.Category;
import com.example.expensetracker.domain.expense.repository.CategoryRepository;
import com.example.expensetracker.domain.expense.repository.ExpenseRepository;
import com.example.expensetracker.domain.expense.repository.RecurringExpenseRepository;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;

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

    private static final Map<String, String> GLOBAL_CANONICAL_ALIASES = buildGlobalCanonicalAliases();

    private static Map<String, String> buildGlobalCanonicalAliases() {
        Map<String, String> aliases = new java.util.HashMap<>(64);
        aliases.put("food & dining", "food");
        aliases.put("food and dining", "food");
        aliases.put("food & drink", "food");
        aliases.put("dining", "food");
        aliases.put("restaurants", "food");
        aliases.put("meals", "food");
        aliases.put("eating out", "food");
        aliases.put("transportation", "transport");
        aliases.put("transport & transit", "transport");
        aliases.put("transit", "transport");
        aliases.put("commute", "transport");
        aliases.put("fuel", "transport");
        aliases.put("utilities & services", "utilities");
        aliases.put("bills & utilities", "utilities");
        aliases.put("utilities & bills", "utilities");
        aliases.put("bills", "utilities");
        aliases.put("entertainment & recreation", "entertainment");
        aliases.put("entertainment & leisure", "entertainment");
        aliases.put("recreation", "entertainment");
        aliases.put("leisure", "entertainment");
        aliases.put("healthcare & medical", "health");
        aliases.put("healthcare", "health");
        aliases.put("health & medical", "health");
        aliases.put("health & wellness", "health");
        aliases.put("medical", "health");
        aliases.put("shopping & retail", "shopping");
        aliases.put("shopping & apparel", "shopping");
        aliases.put("online shopping", "shopping");
        aliases.put("retail", "shopping");
        aliases.put("financial services", "finance");
        aliases.put("finance & banking", "finance");
        aliases.put("banking", "finance");
        aliases.put("fees & charges", "finance");
        aliases.put("other", "general");
        aliases.put("others", "general");
        aliases.put("misc", "general");
        aliases.put("miscellaneous", "general");
        aliases.put("uncategorized", "general");
        aliases.put("housing & rent", "housing");
        aliases.put("rent", "housing");
        aliases.put("home", "housing");
        aliases.put("grocery", "groceries");
        aliases.put("supermarket", "groceries");
        aliases.put("loans", "loan");
        aliases.put("debt", "loan");
        aliases.put("emi", "loan");
        aliases.put("saving", "savings");
        aliases.put("investment", "investments");
        aliases.put("charity", "charity & donations");
        aliases.put("donations", "charity & donations");
        aliases.put("donation", "charity & donations");
        aliases.put("government", "government & legal");
        aliases.put("legal", "government & legal");
        aliases.put("taxes", "government & legal");
        aliases.put("tax", "government & legal");
        aliases.put("personal", "personal care");
        aliases.put("self care", "personal care");
        return Map.copyOf(aliases);
    }

    /** Executes {@code canonicalKey} (canonical key). */
    public static String canonicalKey(String name) {
        if (name == null) {
            return "";
        }
        String normalized = name.trim().toLowerCase(Locale.ROOT).replaceAll("\\s+", " ");
        return GLOBAL_CANONICAL_ALIASES.getOrDefault(normalized, normalized);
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

    /**
     * {@inheritDoc}
     */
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

    /**
     * {@inheritDoc}
     */
    @Override
    @Cacheable(value = "userCategories", key = "#user.id", condition = "#user != null && #user.id != null")
    public List<Category> getUserCategories(User user) {
        validateUser(user);
        log.debug("Loading categories for userId={}", user.getId());
        List<Category> userRaw = categoryRepository.findByUser(user);
        List<Category> globalsRaw = categoryRepository.findByUserIsNull();
        java.util.Set<String> globalKeys = new java.util.HashSet<>();
        if (globalsRaw != null) {
            for (Category g : globalsRaw) {
                if (g != null && g.getName() != null) {
                    globalKeys.add(canonicalKey(g.getName()));
                }
            }
        }
        List<Category> dedupedUser = dedupeByName(userRaw, true);
        List<Category> categories = globalKeys.isEmpty()
                ? dedupedUser
                : dedupedUser.stream()
                        .filter(c -> c != null && c.getName() != null && !globalKeys.contains(canonicalKey(c.getName())))
                        .toList();
        log.debug("Loaded {} categories for userId={}", categories.size(), user.getId());
        return categories;
    }

    /**
     * {@inheritDoc}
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
                if (wa != wb) {
                    return Integer.compare(wa, wb);
                }
                long ia = a != null && a.getId() != null ? a.getId() : Long.MAX_VALUE;
                long ib = b != null && b.getId() != null ? b.getId() : Long.MAX_VALUE;
                return Long.compare(ia, ib);
            });
        }
        Map<String, Category> unique = new LinkedHashMap<>();
        for (Category category : ordered) {
            if (category == null || category.getName() == null) {
                continue;
            }
            String normalized = category.getName().trim().toLowerCase(Locale.ROOT).replaceAll("\\s+", " ");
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
     */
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
