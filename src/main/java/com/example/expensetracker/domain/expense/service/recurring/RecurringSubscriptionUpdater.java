package com.example.expensetracker.domain.expense.service.recurring;

import com.example.expensetracker.domain.expense.model.Category;
import com.example.expensetracker.domain.expense.model.RecurringExpense;
import com.example.expensetracker.domain.expense.repository.CategoryRepository;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.access.AccessDeniedException;

/**
 * Stateless helper for normalizing recurrence frequencies, mapping subscription DTO views,
 * and applying validated patch updates to {@link RecurringExpense} entities (SRP).
 */
@Slf4j
final class RecurringSubscriptionUpdater {

    private static final Set<String> VALID_FREQUENCIES =
            Set.of("DAILY", "WEEKLY", "MONTHLY", "YEARLY", "CUSTOM");

    private RecurringSubscriptionUpdater() {
    }

    static String normalizeFrequency(String frequency) {
        String value = frequency == null || frequency.isBlank()
                ? "MONTHLY"
                : frequency.trim().toUpperCase(Locale.ROOT);
        if (!VALID_FREQUENCIES.contains(value)) {
            throw new IllegalArgumentException("Frequency must be DAILY, WEEKLY, MONTHLY, YEARLY, or CUSTOM");
        }
        return value;
    }

    static Map<String, Object> toSubscriptionView(RecurringExpense sub) {
        Map<String, Object> map = new HashMap<>();
        map.put("id", sub.getId());
        map.put("description", sub.getDescription());
        map.put("amount", sub.getAmount());
        map.put("nextDueDate", sub.getNextDueDate());
        map.put("frequency", sub.getFrequency());
        map.put("intervalDays", sub.getIntervalDays());
        map.put("categoryId", sub.getCategory() != null ? sub.getCategory().getId() : null);
        map.put("categoryName", sub.getCategory() != null ? sub.getCategory().getName() : "Uncategorized");
        return map;
    }

    static void applyUpdates(
            RecurringExpense rec,
            Long ownerId,
            Map<String, Object> updates,
            CategoryRepository categoryRepository) {
        Long recId = rec.getId();
        try {
            if (updates.containsKey("amount") && updates.get("amount") != null) {
                BigDecimal updatedAmount = new BigDecimal(String.valueOf(updates.get("amount")).trim());
                if (updatedAmount.compareTo(BigDecimal.ZERO) <= 0) {
                    throw new IllegalArgumentException("Subscription amount must be greater than zero");
                }
                rec.setAmount(updatedAmount);
            }
            if (updates.containsKey("description") && updates.get("description") != null) {
                String updatedDescription = String.valueOf(updates.get("description")).trim();
                if (updatedDescription.isBlank()) {
                    throw new IllegalArgumentException("Subscription description cannot be blank");
                }
                rec.setDescription(updatedDescription);
            }
            if (updates.containsKey("nextDueDate") && updates.get("nextDueDate") != null) {
                LocalDate newDueDate = LocalDate.parse(String.valueOf(updates.get("nextDueDate")).trim());
                rec.setNextDueDate(newDueDate);
                rec.setRecurrenceAnchor(newDueDate);
            }
            if (updates.containsKey("categoryId") || updates.containsKey("category")) {
                applyCategoryUpdate(rec, ownerId, updates, categoryRepository);
            }
            applyFrequencyUpdate(rec, recId, updates);
        } catch (IllegalArgumentException | AccessDeniedException e) {
            throw e;
        } catch (RuntimeException e) {
            log.warn("Invalid field value while updating subscription id={}: {}",
                    recId, LoggingUtils.sanitize(e.getMessage()));
            throw new IllegalArgumentException("Invalid subscription field value", e);
        }
    }

    private static void applyCategoryUpdate(
            RecurringExpense rec,
            Long ownerId,
            Map<String, Object> updates,
            CategoryRepository categoryRepository) {
        Object catVal = updates.containsKey("categoryId") ? updates.get("categoryId") : updates.get("category");
        if (catVal == null || "".equals(catVal)) {
            rec.setCategory(null);
            return;
        }
        Long catId = Long.valueOf(String.valueOf(catVal).trim());
        Category category = categoryRepository.findById(catId)
                .orElseThrow(() -> new IllegalArgumentException("Category not found"));
        if (category.getUser() != null && !Objects.equals(category.getUser().getId(), ownerId)) {
            throw new AccessDeniedException("Category does not belong to this user");
        }
        rec.setCategory(category);
    }

    private static void applyFrequencyUpdate(RecurringExpense rec, Long recId, Map<String, Object> updates) {
        if (updates.containsKey("frequency")) {
            Object rawFreq = updates.get("frequency");
            String frequency = normalizeFrequency(rawFreq != null ? String.valueOf(rawFreq) : null);
            Integer intervalDays = "CUSTOM".equals(frequency) ? numberValue(updates.get("intervalDays")) : null;
            if ("CUSTOM".equals(frequency) && (intervalDays == null || intervalDays < 1)) {
                log.warn("Invalid intervalDays for updated custom frequency on subscription id={}", recId);
                throw new IllegalArgumentException("Custom frequency requires a positive interval in days");
            }
            rec.setFrequency(frequency);
            rec.setIntervalDays(intervalDays);
        } else if (updates.containsKey("intervalDays") && "CUSTOM".equals(rec.getFrequency())) {
            Integer intervalDays = numberValue(updates.get("intervalDays"));
            if (intervalDays == null || intervalDays < 1) {
                log.warn("Invalid intervalDays for existing custom subscription id={}", recId);
                throw new IllegalArgumentException("Custom frequency requires a positive interval in days");
            }
            rec.setIntervalDays(intervalDays);
        }
    }

    private static Integer numberValue(Object value) {
        return value == null ? null : Integer.valueOf(value.toString().trim());
    }
}
