package com.example.expensetracker.infrastructure.config.bootstrap;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

import com.example.expensetracker.domain.expense.model.Category;
import com.example.expensetracker.domain.expense.repository.CategoryRepository;

/**
 * Seeds the system-wide default categories (Food, Transport, Utilities,
 * Entertainment, Health, Shopping, Finance, Savings, Loan) on startup if they don't already exist, so every
 * new deployment has a baseline category set without manual setup.
 *
 * <p>Global categories are represented as {@link Category} rows with a
 * {@code null} user — this is the same flag {@link
 * com.example.expensetracker.domain.expense.service.category.CategoryServiceImpl#deleteCategory}
 * checks to refuse deleting them: a global category can never be removed
 * through the user-facing delete endpoint, only these ever exist as
 * global, and this is where they're created.</p>
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class CategoryInitializer {

    private final CategoryRepository categoryRepository;

    /** Executes {@code initGlobalCategories} (init global categories). */
    @EventListener(ApplicationReadyEvent.class)
    @Order(1)
    @Transactional
    public void initGlobalCategories() {
        List<String> defaultCategories = List.of(
                // Baseline categories
                "Food", "Transport", "Utilities", "Entertainment",
                "Health", "Shopping", "Finance", "Savings", "Loan",
                // Canonical ML taxonomy display categories
                "Food & Dining", "Transportation", "Shopping & Retail",
                "Entertainment & Recreation", "Healthcare & Medical",
                "Utilities & Services", "Financial Services", "Income",
                "Government & Legal", "Charity & Donations",
                // Extended financial taxonomy categories
                "Housing", "Groceries", "Education", "Personal Care",
                "Travel", "Insurance", "Investments", "General"
        );
        // Load once so duplicate pre-existing global rows cannot trigger NonUniqueResultException
        Set<String> existingNames = new HashSet<>();
        for (Category existing : categoryRepository.findByUserIsNull()) {
            if (existing != null && existing.getName() != null) {
                existingNames.add(existing.getName().trim().toLowerCase(Locale.ROOT));
            }
        }

        List<Category> toCreate = new ArrayList<>();
        for (String catName : defaultCategories) {
            String normalized = catName.trim().toLowerCase(Locale.ROOT);
            if (existingNames.add(normalized)) {
                Category cat = new Category();
                cat.setName(catName);
                cat.setUser(null); // Global category
                toCreate.add(cat);
            }
        }
        if (!toCreate.isEmpty()) {
            try {
                categoryRepository.saveAll(toCreate);
                log.info("Initialized {} global categories in batch", toCreate.size());
            } catch (Exception e) {
                log.warn("Batch global category initialization failed ({}); falling back to per-category save", e.getMessage());
                for (Category cat : toCreate) {
                    try {
                        categoryRepository.save(cat);
                    } catch (Exception itemEx) {
                        log.warn("Could not initialize default category {}: {}", cat.getName(), itemEx.getMessage());
                    }
                }
            }
        }
    }
}
