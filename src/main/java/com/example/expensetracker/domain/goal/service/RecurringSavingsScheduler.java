package com.example.expensetracker.domain.goal.service;

import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.cache.CacheManager;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDate;
import java.util.List;
import java.util.Objects;
import java.util.concurrent.atomic.AtomicBoolean;

import com.example.expensetracker.common.RecurrenceFrequency;
import com.example.expensetracker.common.config.NotificationProperties;
import com.example.expensetracker.domain.goal.model.SavingsGoal;
import com.example.expensetracker.domain.goal.repository.SavingsGoalRepository;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;

/**
 * Scheduled background service that processes recurring savings goals
 * (e.g. monthly chit funds, SIPs, RD auto-deposits).
 *
 * @author Yogeshwaran
 * @version 1.1
 * @see SavingsGoal
 */
@Slf4j
@Component
@SuppressWarnings("java:S6809")
public class RecurringSavingsScheduler {

    private static final int MAX_CATCHUP_OCCURRENCES = 366;

    private final SavingsGoalRepository savingsGoalRepository;
    private final TransactionTemplate transactionTemplate;
    private final Clock clock;
    private final NotificationProperties notificationProperties;
    private final AtomicBoolean running = new AtomicBoolean(false);

    public RecurringSavingsScheduler(
            SavingsGoalRepository savingsGoalRepository,
            TransactionTemplate transactionTemplate,
            CacheManager cacheManager,
            Clock clock) {
        this(savingsGoalRepository, transactionTemplate, cacheManager, clock, null);
    }

    @Autowired
    public RecurringSavingsScheduler(
            SavingsGoalRepository savingsGoalRepository,
            @Autowired(required = false) TransactionTemplate transactionTemplate,
            @Autowired(required = false) CacheManager cacheManager,
            @Autowired(required = false) Clock clock,
            @Autowired(required = false) NotificationProperties notificationProperties) {
        this.savingsGoalRepository = Objects.requireNonNull(
                savingsGoalRepository, "savingsGoalRepository must not be null");
        this.transactionTemplate = transactionTemplate;
        this.clock = clock != null ? clock : Clock.systemUTC();
        this.notificationProperties = notificationProperties != null
                ? notificationProperties
                : NotificationProperties.defaults();
    }

    private LocalDate today() {
        return notificationProperties.today(clock);
    }

    /**
     * Processes all recurring savings goals whose installment is due on or before today.
     */
    @Scheduled(cron = "0 0 0 * * *", zone = "${app.notifications.zone:Asia/Kolkata}")
    public void processRecurringSavings() {
        if (!running.compareAndSet(false, true)) {
            log.info("Skipping overlapping recurring savings run; another execution is already in progress.");
            return;
        }
        try {
            LocalDate cutoff = today();
            log.info("Processing due recurring savings goals (chits, recurring deposits, SIPs)...");
            List<SavingsGoal> dueGoals =
                    savingsGoalRepository.findByIsRecurringTrueAndNextDueDateLessThanEqual(cutoff);
            if (dueGoals == null || dueGoals.isEmpty()) {
                log.info("Finished processing recurring savings goals. Processed 0 installments, 0 failures.");
                return;
            }

            int processedCount = 0;
            int failedCount = 0;
            for (SavingsGoal goal : dueGoals) {
                if (goal == null || goal.getNextDueDate() == null) {
                    continue;
                }
                try {
                    processedCount += processInOwnTransaction(goal, cutoff);
                } catch (Exception itemEx) {
                    failedCount++;
                    log.error("CRITICAL: Failed to process recurring savings installment for goal id={} userId={}: {}",
                            goal.getId(), goal.getUser() != null ? goal.getUser().getId() : "null",
                            LoggingUtils.sanitize(itemEx.getMessage()), itemEx);
                }
            }
            log.info("Finished processing recurring savings goals. Processed {} installments, {} failures.",
                    processedCount, failedCount);
        } finally {
            running.set(false);
        }
    }

    private int processInOwnTransaction(SavingsGoal listed, LocalDate cutoff) {
        if (transactionTemplate == null) {
            return processInstallments(listed, cutoff);
        }
        Integer deposited = transactionTemplate.execute(status ->
                savingsGoalRepository.findById(listed.getId())
                        .map(goal -> processInstallments(goal, cutoff))
                        .orElse(0));
        return deposited == null ? 0 : deposited;
    }

    private int processInstallments(SavingsGoal goal, LocalDate cutoff) {
        int deposited = 0;
        int iterations = 0;
        while (goal.getNextDueDate() != null && !goal.getNextDueDate().isAfter(cutoff)) {
            if (iterations >= MAX_CATCHUP_OCCURRENCES) {
                log.error("Recurring savings goal id={} hit catch-up safety cap ({} iterations); halting further catch-up in this run.",
                        goal.getId(), MAX_CATCHUP_OCCURRENCES);
                break;
            }
            iterations++;
            if (goal.getEndDate() != null && goal.getNextDueDate().isAfter(goal.getEndDate())) {
                goal.setIsRecurring(false);
                log.info("Recurring savings goal id={} passed its end date {}; recurring plan stopped",
                        goal.getId(), goal.getEndDate());
                break;
            }
            if ("COMPLETED".equals(goal.getStatus())) {
                goal.setIsRecurring(false);
                log.info("Recurring savings goal id={} is already COMPLETED; recurring plan stopped", goal.getId());
                break;
            }

            BigDecimal installment = goal.getRecurringAmount() != null
                    ? goal.getRecurringAmount()
                    : BigDecimal.ZERO;

            if (!"PAUSED".equals(goal.getStatus()) && installment.compareTo(BigDecimal.ZERO) > 0) {
                BigDecimal current = goal.getCurrentAmount() != null
                        ? goal.getCurrentAmount() : BigDecimal.ZERO;
                BigDecimal updated = current.add(installment);
                goal.setCurrentAmount(updated);
                deposited++;

                if (goal.getTargetAmount() != null
                        && updated.compareTo(goal.getTargetAmount()) >= 0) {
                    goal.setStatus("COMPLETED");
                    goal.setIsRecurring(false);
                    log.info("Recurring savings goal id={} reached target ({}) and auto-marked COMPLETED; recurring plan stopped",
                            goal.getId(), goal.getTargetAmount());
                }
            }

            LocalDate nextDate = nextOccurrence(goal);
            if (!nextDate.isAfter(goal.getNextDueDate())) {
                log.warn("Recurring savings goal {} next date {} is not after current due date {}",
                        goal.getId(), nextDate, goal.getNextDueDate());
                goal.setNextDueDate(goal.getNextDueDate().plusMonths(1));
            } else {
                goal.setNextDueDate(nextDate);
            }
            if ("COMPLETED".equals(goal.getStatus())) {
                break;
            }
        }
        savingsGoalRepository.save(goal);
        return deposited;
    }

    /**
     * Catches up on any missed recurring savings installments when the application starts up.
     */
    @EventListener(ApplicationReadyEvent.class)
    public void onApplicationReady() {
        log.info("Application ready: running startup check for missed recurring savings installments...");
        processRecurringSavings();
    }

    private LocalDate nextOccurrence(SavingsGoal goal) {
        return RecurrenceFrequency
                .fromString(goal.getFrequency())
                .nextOccurrence(goal.getNextDueDate(), goal.getIntervalDays(), goal.getRecurrenceAnchor());
    }
}
