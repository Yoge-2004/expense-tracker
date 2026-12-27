package com.example.expensetracker.domain.goal.service;

import com.example.expensetracker.domain.goal.dto.SavingsGoalDto;
import com.example.expensetracker.domain.goal.dto.SavingsGoalRequest;
import com.example.expensetracker.domain.goal.mapper.SavingsGoalMapper;
import com.example.expensetracker.domain.goal.model.SavingsGoal;
import com.example.expensetracker.domain.goal.repository.SavingsGoalRepository;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import java.math.BigDecimal;
import java.util.List;
import java.util.Objects;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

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

    private final SavingsGoalRepository savingsGoalRepository;

    public SavingsGoalServiceImpl(SavingsGoalRepository savingsGoalRepository) {
        this.savingsGoalRepository = Objects.requireNonNull(savingsGoalRepository, "savingsGoalRepository must not be null");
    }

    @Override
    @Transactional
    public SavingsGoalDto createGoal(SavingsGoalRequest request, User user) {
        SavingsGoalUpdateHelper.validateUser(user);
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
        SavingsGoalUpdateHelper.validateRecurringFields(request);

        log.info("Creating savings goal for userId={}: name={}, targetAmount={}",
                user.getId(), LoggingUtils.sanitize(request.name()), request.targetAmount());
        SavingsGoal goal = SavingsGoalMapper.toEntity(request, user);
        SavingsGoal saved = savingsGoalRepository.save(goal);
        log.info("Savings goal created with id={} for userId={}", saved.getId(), user.getId());
        return SavingsGoalMapper.toDto(saved);
    }

    @Override
    public List<SavingsGoalDto> getUserGoals(User user) {
        SavingsGoalUpdateHelper.validateUser(user);
        log.debug("Loading savings goals for userId={}", user.getId());
        List<SavingsGoal> raw = savingsGoalRepository.findByUser(user);
        List<SavingsGoalDto> goals = (raw == null ? List.<SavingsGoal>of() : raw)
                .stream()
                .map(SavingsGoalMapper::toDto)
                .toList();
        log.debug("Loaded {} user savings goals for userId={}", goals.size(), user.getId());
        return goals;
    }

    @Override
    @Transactional
    public SavingsGoalDto updateGoal(Long goalId, SavingsGoalRequest request, User user) {
        SavingsGoalUpdateHelper.validateGoalId(goalId);
        SavingsGoalUpdateHelper.validateUser(user);
        if (request == null) {
            throw new IllegalArgumentException("Savings goal request cannot be null");
        }
        if (request.targetAmount() != null && request.targetAmount().compareTo(BigDecimal.ZERO) <= 0) {
            throw new IllegalArgumentException("Target amount must be greater than zero");
        }
        SavingsGoalUpdateHelper.validateRecurringFields(request);

        log.info("Updating savings goal id={} for userId={}", goalId, user.getId());
        SavingsGoal existing = savingsGoalRepository.findById(goalId)
                .orElseThrow(() -> new IllegalArgumentException("Savings goal not found"));

        SavingsGoalUpdateHelper.verifyOwnership(existing, user, "Update denied");
        SavingsGoalUpdateHelper.applyUpdates(existing, request);

        SavingsGoal saved = savingsGoalRepository.save(existing);
        log.info("Savings goal id={} updated successfully for userId={}", saved.getId(), user.getId());
        return SavingsGoalMapper.toDto(saved);
    }

    @Override
    @Transactional
    public SavingsGoalDto depositToGoal(Long goalId, BigDecimal amount, User user) {
        SavingsGoalUpdateHelper.validateGoalId(goalId);
        SavingsGoalUpdateHelper.validateUser(user);
        log.info("Processing deposit of {} to savings goal id={} for userId={}", amount, goalId, user.getId());
        if (amount == null || amount.compareTo(BigDecimal.ZERO) <= 0) {
            log.warn("Rejected non-positive deposit amount={} for goalId={}", amount, goalId);
            throw new IllegalArgumentException("Deposit amount must be greater than zero");
        }

        SavingsGoal goal = savingsGoalRepository.findById(goalId)
                .orElseThrow(() -> new IllegalArgumentException("Savings goal not found"));

        SavingsGoalUpdateHelper.verifyOwnership(goal, user, "Deposit rejected");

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
                && !SavingsGoalUpdateHelper.STATUS_COMPLETED.equals(updated.getStatus())) {
            updated.setStatus(SavingsGoalUpdateHelper.STATUS_COMPLETED);
            log.info("Savings goal id={} reached target amount ({}) and marked COMPLETED",
                    goalId, updated.getTargetAmount());
            updated = savingsGoalRepository.save(updated);
        }

        log.info("Deposit applied to savings goal id={}: newCurrentAmount={}, status={}",
                goalId, updated.getCurrentAmount(), updated.getStatus());
        return SavingsGoalMapper.toDto(updated);
    }

    @Override
    @Transactional
    public void deleteGoal(Long goalId, User user) {
        SavingsGoalUpdateHelper.validateGoalId(goalId);
        SavingsGoalUpdateHelper.validateUser(user);
        log.info("Deleting savings goal id={} for userId={}", goalId, user.getId());
        SavingsGoal goal = savingsGoalRepository.findById(goalId)
                .orElseThrow(() -> new IllegalArgumentException("Savings goal not found"));

        SavingsGoalUpdateHelper.verifyOwnership(goal, user, "Deletion rejected");

        savingsGoalRepository.delete(goal);
        log.info("Savings goal id={} deleted successfully for userId={}", goalId, user.getId());
    }

    @Override
    public List<SavingsGoalDto> getRecurringGoals(User user) {
        SavingsGoalUpdateHelper.validateUser(user);
        log.debug("Loading recurring savings goals for userId={}", user.getId());
        List<SavingsGoal> raw = savingsGoalRepository.findByUserAndIsRecurringTrue(user);
        List<SavingsGoalDto> list = (raw == null ? List.<SavingsGoal>of() : raw)
                .stream()
                .map(SavingsGoalMapper::toDto)
                .toList();
        log.debug("Loaded {} recurring savings commitments for userId={}", list.size(), user.getId());
        return list;
    }
}
