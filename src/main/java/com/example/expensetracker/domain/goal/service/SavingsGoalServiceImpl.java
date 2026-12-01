package com.example.expensetracker.domain.goal.service;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.math.BigDecimal;
import java.util.List;

import com.example.expensetracker.domain.goal.dto.SavingsGoalDto;
import com.example.expensetracker.domain.goal.dto.SavingsGoalRequest;
import com.example.expensetracker.domain.goal.mapper.SavingsGoalMapper;
import com.example.expensetracker.domain.goal.model.SavingsGoal;
import com.example.expensetracker.domain.goal.repository.SavingsGoalRepository;
import com.example.expensetracker.domain.user.model.User;



/**
 * Implementation of {@link SavingsGoalService} managing lifecycle, milestone deposits,
 * target completion detection, and ownership enforcement for user savings goals.
 *
 * @author Yogeshwaran
 */
@Slf4j
@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class SavingsGoalServiceImpl implements SavingsGoalService {

    private final SavingsGoalRepository savingsGoalRepository;

    /**
     * {@inheritDoc}
     */
    @Override
    @Transactional
    public SavingsGoalDto createGoal(SavingsGoalRequest request, User user) {
        if (user == null || user.getId() == null) {
            log.warn("Rejected savings goal creation with null user context");
            throw new IllegalArgumentException("User must be specified");
        }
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

        log.info("Creating savings goal for userId={}: name={}, targetAmount={}",
                user.getId(), request.name(), request.targetAmount());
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
        if (user == null || user.getId() == null) {
            throw new IllegalArgumentException("User must be specified");
        }
        log.debug("Loading savings goals for userId={}", user.getId());
        List<SavingsGoalDto> goals = savingsGoalRepository.findByUser(user)
                .stream()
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
        if (goalId == null) {
            throw new IllegalArgumentException("Goal ID cannot be null");
        }
        if (user == null || user.getId() == null) {
            throw new IllegalArgumentException("User must be specified");
        }
        if (request == null) {
            throw new IllegalArgumentException("Savings goal request cannot be null");
        }
        if (request.targetAmount() != null && request.targetAmount().compareTo(BigDecimal.ZERO) <= 0) {
            throw new IllegalArgumentException("Target amount must be greater than zero");
        }

        log.info("Updating savings goal id={} for userId={}", goalId, user.getId());
        SavingsGoal existing = savingsGoalRepository.findById(goalId)
                .orElseThrow(() -> new IllegalArgumentException("Savings goal not found"));

        if (!existing.getUser().getId().equals(user.getId())) {
            log.warn("Update denied - ownership mismatch: savings goal id={} does not belong to userId={}", goalId, user.getId());
            throw new IllegalArgumentException("Savings goal does not belong to this user");
        }

        if (request.name() != null) {
            if (request.name().isBlank()) {
                throw new IllegalArgumentException("Goal name cannot be blank");
            }
            existing.setName(request.name().trim());
        }
        if (request.targetAmount() != null) {
            existing.setTargetAmount(request.targetAmount());
        }
        // FIXED: previously request.getCurrentAmount() could be set directly via updateGoal,
        // bypassing depositToGoal's validation and atomic increment. This allowed a user to
        // arbitrarily set currentAmount (including above target) without going through the
        // deposit flow, and also skipped the COMPLETED status auto-transition. We now ignore
        // currentAmount on update — use POST /savings/goals/{id}/deposit to add funds.
        // If you genuinely need to adjust currentAmount (e.g. correction), add an admin endpoint.
        if (request.targetDate() != null) {
            existing.setTargetDate(request.targetDate());
        }
        if (request.status() != null) {
            existing.setStatus(request.status());
        }
        if (request.isRecurring() != null) {
            existing.setIsRecurring(request.isRecurring());
            if (!request.isRecurring()) {
                existing.setRecurringAmount(null);
                existing.setFrequency(null);
                existing.setIntervalDays(null);
                existing.setNextDueDate(null);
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
            }
            if (request.endDate() != null) {
                existing.setEndDate(request.endDate());
            }
        }

        // Synchronize COMPLETED / IN_PROGRESS status when targetAmount changes relative to currentAmount.
        if (existing.getTargetAmount() != null && existing.getCurrentAmount() != null) {
            int cmp = existing.getCurrentAmount().compareTo(existing.getTargetAmount());
            if (cmp >= 0 && !"COMPLETED".equals(existing.getStatus())) {
                existing.setStatus("COMPLETED");
                log.info("Savings goal id={} auto-marked COMPLETED (target lowered below current saved)", goalId);
            } else if (cmp < 0 && "COMPLETED".equals(existing.getStatus()) && !"COMPLETED".equals(request.status())) {
                existing.setStatus("IN_PROGRESS");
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
        if (goalId == null) {
            throw new IllegalArgumentException("Goal ID cannot be null");
        }
        if (user == null || user.getId() == null) {
            throw new IllegalArgumentException("User must be specified");
        }
        log.info("Processing deposit of {} to savings goal id={} for userId={}", amount, goalId, user.getId());
        if (amount == null || amount.compareTo(BigDecimal.ZERO) <= 0) {
            log.warn("Rejected non-positive deposit amount={} for goalId={}", amount, goalId);
            throw new IllegalArgumentException("Deposit amount must be greater than zero");
        }

        SavingsGoal goal = savingsGoalRepository.findById(goalId)
                .orElseThrow(() -> new IllegalArgumentException("Savings goal not found"));

        if (!goal.getUser().getId().equals(user.getId())) {
            log.warn("Deposit rejected - ownership mismatch: savings goal id={} does not belong to userId={}", goalId, user.getId());
            throw new IllegalArgumentException("Savings goal does not belong to this user");
        }

        // CONCURRENCY FIX: previously, two concurrent deposits both read goal.getCurrentAmount(),
        // both computed the same updatedAmount, and last-writer-wins silently lost one deposit.
        // We now use an atomic SQL UPDATE that increments current_amount by `amount` in a single
        // statement. The SELECT above is retained only for ownership validation; the UPDATE
        // is the source of truth for the new total. We then re-read the row to get the actual
        // new currentAmount and to apply the COMPLETED status transition.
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
                && !"COMPLETED".equals(updated.getStatus())) {
            updated.setStatus("COMPLETED");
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
        if (goalId == null) {
            throw new IllegalArgumentException("Goal ID cannot be null");
        }
        if (user == null || user.getId() == null) {
            throw new IllegalArgumentException("User must be specified");
        }
        log.info("Deleting savings goal id={} for userId={}", goalId, user.getId());
        SavingsGoal goal = savingsGoalRepository.findById(goalId)
                .orElseThrow(() -> new IllegalArgumentException("Savings goal not found"));

        if (!goal.getUser().getId().equals(user.getId())) {
            log.warn("Deletion rejected - ownership mismatch: savings goal id={} does not belong to userId={}", goalId, user.getId());
            throw new IllegalArgumentException("Savings goal does not belong to this user");
        }

        savingsGoalRepository.delete(goal);
        log.info("Savings goal id={} deleted successfully for userId={}", goalId, user.getId());
    }

    /**
     * {@inheritDoc}
     */
    @Override
    public List<SavingsGoalDto> getRecurringGoals(User user) {
        if (user == null || user.getId() == null) {
            throw new IllegalArgumentException("User must be specified");
        }
        log.debug("Loading recurring savings goals for userId={}", user.getId());
        List<SavingsGoalDto> list = savingsGoalRepository.findByUserAndIsRecurringTrue(user)
                .stream()
                .map(SavingsGoalMapper::toDto)
                .toList();
        log.debug("Loaded {} recurring savings commitments for userId={}", list.size(), user.getId());
        return list;
    }
}
