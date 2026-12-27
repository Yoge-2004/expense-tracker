package com.example.expensetracker.domain.goal.service;

import com.example.expensetracker.domain.goal.dto.SavingsGoalRequest;
import com.example.expensetracker.domain.goal.model.SavingsGoal;
import com.example.expensetracker.domain.user.model.User;
import java.math.BigDecimal;
import java.util.Locale;
import java.util.Objects;
import java.util.Set;
import lombok.extern.slf4j.Slf4j;

/**
 * Validation, status normalization, ownership enforcement, and update field application
 * helpers for {@link SavingsGoalServiceImpl}.
 */
@Slf4j
final class SavingsGoalUpdateHelper {

    static final String STATUS_COMPLETED = "COMPLETED";
    static final String STATUS_IN_PROGRESS = "IN_PROGRESS";
    private static final Set<String> VALID_STATUSES = Set.of("IN_PROGRESS", "COMPLETED", "PAUSED", "CANCELLED");

    private SavingsGoalUpdateHelper() {
    }

    static void validateUser(User user) {
        if (user == null || user.getId() == null) {
            log.warn("Rejected savings goal operation with null user context");
            throw new IllegalArgumentException("User must be specified");
        }
    }

    static void validateGoalId(Long goalId) {
        if (goalId == null) {
            throw new IllegalArgumentException("Goal ID cannot be null");
        }
    }

    static void validateRecurringFields(SavingsGoalRequest request) {
        if (Boolean.FALSE.equals(request.isRecurring())) {
            return;
        }
        if (request.recurringAmount() != null && request.recurringAmount().compareTo(BigDecimal.ZERO) <= 0) {
            throw new IllegalArgumentException("Recurring amount must be greater than zero");
        }
        if (request.intervalDays() != null && request.intervalDays() < 1) {
            throw new IllegalArgumentException("Recurring interval days must be at least 1");
        }
    }

    static void verifyOwnership(SavingsGoal goal, User user, String action) {
        Long ownerId = goal.getUser() != null ? goal.getUser().getId() : null;
        if (!Objects.equals(ownerId, user.getId())) {
            log.warn("{} - ownership mismatch: savings goal id={} does not belong to userId={}",
                    action, goal.getId(), user.getId());
            throw new IllegalArgumentException("Savings goal does not belong to this user");
        }
    }

    static void applyUpdates(SavingsGoal existing, SavingsGoalRequest request) {
        if (request.name() != null) {
            if (request.name().isBlank()) {
                throw new IllegalArgumentException("Goal name cannot be blank");
            }
            existing.setName(request.name().trim());
        }
        if (request.targetAmount() != null) {
            existing.setTargetAmount(request.targetAmount());
        }
        // currentAmount is intentionally ignored on update — use depositToGoal for atomic increments.
        if (request.targetDate() != null) {
            existing.setTargetDate(request.targetDate());
        }
        String normalizedRequestStatus = null;
        if (request.status() != null) {
            normalizedRequestStatus = normalizeStatus(request.status());
            existing.setStatus(normalizedRequestStatus);
        }
        applyRecurrenceFields(existing, request);
        synchronizeCompletionStatus(existing, normalizedRequestStatus);
    }

    private static void applyRecurrenceFields(SavingsGoal existing, SavingsGoalRequest request) {
        if (request.isRecurring() != null) {
            existing.setIsRecurring(request.isRecurring());
            if (!request.isRecurring()) {
                existing.setRecurringAmount(null);
                existing.setFrequency(null);
                existing.setIntervalDays(null);
                existing.setNextDueDate(null);
                existing.setRecurrenceAnchor(null);
                existing.setEndDate(null);
            }
        }
        if (!Boolean.FALSE.equals(request.isRecurring())) {
            if (request.recurringAmount() != null) {
                existing.setRecurringAmount(request.recurringAmount());
            }
            if (request.frequency() != null) {
                existing.setFrequency(request.frequency());
            }
            if (request.intervalDays() != null) {
                existing.setIntervalDays(request.intervalDays());
            }
            if (request.nextDueDate() != null) {
                existing.setNextDueDate(request.nextDueDate());
                existing.setRecurrenceAnchor(request.nextDueDate());
            }
            if (request.endDate() != null) {
                existing.setEndDate(request.endDate());
            }
        }
    }

    private static void synchronizeCompletionStatus(SavingsGoal existing, String normalizedRequestStatus) {
        if (existing.getTargetAmount() == null || existing.getCurrentAmount() == null) {
            return;
        }
        int cmp = existing.getCurrentAmount().compareTo(existing.getTargetAmount());
        if (cmp >= 0 && !STATUS_COMPLETED.equals(existing.getStatus())) {
            existing.setStatus(STATUS_COMPLETED);
            log.info("Savings goal id={} auto-marked COMPLETED (target lowered below current saved)", existing.getId());
        } else if (cmp < 0 && STATUS_COMPLETED.equals(existing.getStatus()) && !STATUS_COMPLETED.equals(normalizedRequestStatus)) {
            existing.setStatus(STATUS_IN_PROGRESS);
            log.info("Savings goal id={} reopened to IN_PROGRESS (target raised above current saved)", existing.getId());
        }
    }

    private static String normalizeStatus(String status) {
        if (status.isBlank()) {
            throw new IllegalArgumentException("Goal status cannot be blank");
        }
        String normalized = status.trim().toUpperCase(Locale.ROOT);
        if (!VALID_STATUSES.contains(normalized)) {
            throw new IllegalArgumentException("Invalid goal status: must be IN_PROGRESS, COMPLETED, PAUSED, or CANCELLED");
        }
        return normalized;
    }
}
