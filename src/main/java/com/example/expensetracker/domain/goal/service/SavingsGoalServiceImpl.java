package com.example.expensetracker.domain.goal.service;

import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.math.BigDecimal;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.Set;

import com.example.expensetracker.domain.goal.dto.SavingsGoalDto;
import com.example.expensetracker.domain.goal.dto.SavingsGoalRequest;
import com.example.expensetracker.domain.goal.mapper.SavingsGoalMapper;
import com.example.expensetracker.domain.goal.model.SavingsGoal;
import com.example.expensetracker.domain.goal.repository.SavingsGoalRepository;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;

/**
 * Implementation of {@link SavingsGoalService} managing lifecycle, milestone deposits,
 * target completion detection, and ownership enforcement for user savings goals.
 *
 * @author Yogeshwaran
 */
@Slf4j
@Service
@Transactional(readOnly = true)
public class SavingsGoalServiceImpl implements SavingsGoalService {

    private static final String STATUS_COMPLETED = "COMPLETED";
    private static final String STATUS_IN_PROGRESS = "IN_PROGRESS";
    private static final Set<String> VALID_STATUSES = Set.of("IN_PROGRESS", "COMPLETED", "PAUSED", "CANCELLED");

    private final SavingsGoalRepository savingsGoalRepository;

    public SavingsGoalServiceImpl(SavingsGoalRepository savingsGoalRepository) {
        this.savingsGoalRepository = Objects.requireNonNull(savingsGoalRepository, "savingsGoalRepository must not be null");
    }

    /**
     * {@inheritDoc}
     */
    @Override
    @Transactional
    public SavingsGoalDto createGoal(SavingsGoalRequest request, User user) {
        validateUser(user);
        if (request == null) {
            log.warn("Rejected null savings goal request for userId={}", user.getId());
            throw new IllegalArgumentException("Savings goal request cannot be null");
        }
        if (request.name() == null || request.name().isBlank()) {
            log.warn("Rejected savings goal creation with blank name for userId={}", user.getId());
            throw new IllegalArgumentException("Goal name cannot be blank");
        }
        if (request.targetAmount() == null || request.targetAmount().compareTo(BigDecimal.ZERO) <= 0) {
            log.warn("Rejected non-positive savings goal target={} for userId={}",
                    request.targetAmount(), user.getId());
            throw new IllegalArgumentException("Target amount must be greater than zero");
        }
        validateRecurringFields(request);

        log.info("Creating savings goal for userId={}: name={}, targetAmount={}",
                user.getId(), LoggingUtils.sanitize(request.name()), request.targetAmount());
        SavingsGoal goal = SavingsGoalMapper.toEntity(request, user);
        SavingsGoal saved = savingsGoalRepository.save(goal);
        log.info("Savings goal created with id={} for userId={}", saved.getId(), user.getId());
        return SavingsGoalMapper.toDto(saved);
    }

    /**
     * {@inheritDoc}
     */
    @Override
    public List<SavingsGoalDto> getUserGoals(User user) {
        validateUser(user);
        log.debug("Loading savings goals for userId={}", user.getId());
        List<SavingsGoal> raw = savingsGoalRepository.findByUser(user);
        List<SavingsGoalDto> goals = (raw == null ? List.<SavingsGoal>of() : raw)
                .stream()
                .filter(Objects::nonNull)
                .map(SavingsGoalMapper::toDto)
                .toList();
        log.debug("Loaded {} user savings goals for userId={}", goals.size(), user.getId());
        return goals;
    }

    /**
     * {@inheritDoc}
     */
    @Override
    @Transactional
    public SavingsGoalDto updateGoal(Long goalId, SavingsGoalRequest request, User user) {
        validateGoalId(goalId);
        validateUser(user);
        if (request == null) {
            throw new IllegalArgumentException("Savings goal request cannot be null");
        }
        if (request.targetAmount() != null && request.targetAmount().compareTo(BigDecimal.ZERO) <= 0) {
            throw new IllegalArgumentException("Target amount must be greater than zero");
        }
        validateRecurringFields(request);

        log.info("Updating savings goal id={} for userId={}", goalId, user.getId());
        SavingsGoal existing = savingsGoalRepository.findById(goalId)
                .orElseThrow(() -> new IllegalArgumentException("Savings goal not found"));

        verifyOwnership(existing, user, "Update denied");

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

        // Synchronize COMPLETED / IN_PROGRESS status when targetAmount changes relative to currentAmount.
        if (existing.getTargetAmount() != null && existing.getCurrentAmount() != null) {
            int cmp = existing.getCurrentAmount().compareTo(existing.getTargetAmount());
            if (cmp >= 0 && !STATUS_COMPLETED.equals(existing.getStatus())) {
                existing.setStatus(STATUS_COMPLETED);
                log.info("Savings goal id={} auto-marked COMPLETED (target lowered below current saved)", goalId);
            } else if (cmp < 0 && STATUS_COMPLETED.equals(existing.getStatus()) && !STATUS_COMPLETED.equals(normalizedRequestStatus)) {
                existing.setStatus(STATUS_IN_PROGRESS);
                log.info("Savings goal id={} reopened to IN_PROGRESS (target raised above current saved)", goalId);
            }
        }

        SavingsGoal saved = savingsGoalRepository.save(existing);
        log.info("Savings goal id={} updated successfully for userId={}", saved.getId(), user.getId());
        return SavingsGoalMapper.toDto(saved);
    }

    /**
     * {@inheritDoc}
     */
    @Override
    @Transactional
    public SavingsGoalDto depositToGoal(Long goalId, BigDecimal amount, User user) {
        validateGoalId(goalId);
        validateUser(user);
        log.info("Processing deposit of {} to savings goal id={} for userId={}", amount, goalId, user.getId());
        if (amount == null || amount.compareTo(BigDecimal.ZERO) <= 0) {
            log.warn("Rejected non-positive deposit amount={} for goalId={}", amount, goalId);
            throw new IllegalArgumentException("Deposit amount must be greater than zero");
        }

        SavingsGoal goal = savingsGoalRepository.findById(goalId)
                .orElseThrow(() -> new IllegalArgumentException("Savings goal not found"));

        verifyOwnership(goal, user, "Deposit rejected");

        int affected = savingsGoalRepository.addToCurrentAmount(goalId, user, amount);
        if (affected != 1) {
            log.error("Atomic deposit update affected {} rows for goalId={} userId={}", affected, goalId, user.getId());
            throw new IllegalStateException("Failed to apply deposit — please try again");
        }

        // Re-read to get the authoritative new value and to check the completion threshold.
        SavingsGoal updated = savingsGoalRepository.findById(goalId)
                .orElseThrow(() -> new IllegalStateException("Savings goal vanished mid-deposit"));

        if (updated.getTargetAmount() != null
                && updated.getCurrentAmount() != null
                && updated.getCurrentAmount().compareTo(updated.getTargetAmount()) >= 0
                && !STATUS_COMPLETED.equals(updated.getStatus())) {
            updated.setStatus(STATUS_COMPLETED);
            log.info("Savings goal id={} reached target amount ({}) and marked COMPLETED",
                    goalId, updated.getTargetAmount());
            updated = savingsGoalRepository.save(updated);
        }

        log.info("Deposit applied to savings goal id={}: newCurrentAmount={}, status={}",
                goalId, updated.getCurrentAmount(), updated.getStatus());
        return SavingsGoalMapper.toDto(updated);
    }

    /**
     * {@inheritDoc}
     */
    @Override
    @Transactional
    public void deleteGoal(Long goalId, User user) {
        validateGoalId(goalId);
        validateUser(user);
        log.info("Deleting savings goal id={} for userId={}", goalId, user.getId());
        SavingsGoal goal = savingsGoalRepository.findById(goalId)
                .orElseThrow(() -> new IllegalArgumentException("Savings goal not found"));

        verifyOwnership(goal, user, "Deletion rejected");

        savingsGoalRepository.delete(goal);
        log.info("Savings goal id={} deleted successfully for userId={}", goalId, user.getId());
    }

    /**
     * {@inheritDoc}
     */
    @Override
    public List<SavingsGoalDto> getRecurringGoals(User user) {
        validateUser(user);
        log.debug("Loading recurring savings goals for userId={}", user.getId());
        List<SavingsGoal> raw = savingsGoalRepository.findByUserAndIsRecurringTrue(user);
        List<SavingsGoalDto> list = (raw == null ? List.<SavingsGoal>of() : raw)
                .stream()
                .filter(Objects::nonNull)
                .map(SavingsGoalMapper::toDto)
                .toList();
        log.debug("Loaded {} recurring savings commitments for userId={}", list.size(), user.getId());
        return list;
    }

    private void validateUser(User user) {
        if (user == null || user.getId() == null) {
            log.warn("Rejected savings goal operation with null user context");
            throw new IllegalArgumentException("User must be specified");
        }
    }

    private void validateGoalId(Long goalId) {
        if (goalId == null) {
            throw new IllegalArgumentException("Goal ID cannot be null");
        }
    }

    private void validateRecurringFields(SavingsGoalRequest request) {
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

    private String normalizeStatus(String status) {
        if (status.isBlank()) {
            throw new IllegalArgumentException("Goal status cannot be blank");
        }
        String normalized = status.trim().toUpperCase(Locale.ROOT);
        if (!VALID_STATUSES.contains(normalized)) {
            throw new IllegalArgumentException("Invalid goal status: must be IN_PROGRESS, COMPLETED, PAUSED, or CANCELLED");
        }
        return normalized;
    }

    private void verifyOwnership(SavingsGoal goal, User user, String action) {
        Long ownerId = goal.getUser() != null ? goal.getUser().getId() : null;
        if (!Objects.equals(ownerId, user.getId())) {
            log.warn("{} - ownership mismatch: savings goal id={} does not belong to userId={}",
                    action, goal.getId(), user.getId());
            throw new IllegalArgumentException("Savings goal does not belong to this user");
        }
    }
}
