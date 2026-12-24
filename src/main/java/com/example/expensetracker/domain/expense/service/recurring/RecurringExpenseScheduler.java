package com.example.expensetracker.domain.expense.service.recurring;

import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;
import java.time.Clock;
import java.time.LocalDate;
import java.util.List;
import java.util.Objects;
import java.util.concurrent.atomic.AtomicBoolean;

import com.example.expensetracker.common.RecurrenceFrequency;
import com.example.expensetracker.common.config.NotificationProperties;
import com.example.expensetracker.domain.expense.model.Expense;
import com.example.expensetracker.domain.expense.model.RecurringExpense;
import com.example.expensetracker.domain.expense.repository.ExpenseRepository;
import com.example.expensetracker.domain.expense.repository.RecurringExpenseRepository;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;

/**
 * Scheduled background service that processes recurring expense subscriptions
 * (e.g. Netflix, Spotify, gym memberships).
 *
 * @author Yogeshwaran
 * @version 1.1
 * @see RecurringExpense
 * @see Expense
 */
@Slf4j
@Component
@SuppressWarnings("java:S6809")
public class RecurringExpenseScheduler {

    private static final int MAX_CATCHUP_OCCURRENCES = 366;

    private final RecurringExpenseRepository recurringExpenseRepository;
    private final ExpenseRepository expenseRepository;
    private final TransactionTemplate transactionTemplate;
    private final Clock clock;
    private final NotificationProperties notificationProperties;
    private final AtomicBoolean running = new AtomicBoolean(false);

    public RecurringExpenseScheduler(
            RecurringExpenseRepository recurringExpenseRepository,
            ExpenseRepository expenseRepository,
            TransactionTemplate transactionTemplate,
            Clock clock) {
        this(recurringExpenseRepository, expenseRepository, transactionTemplate, clock, null);
    }

    @Autowired
    public RecurringExpenseScheduler(
            RecurringExpenseRepository recurringExpenseRepository,
            ExpenseRepository expenseRepository,
            @Autowired(required = false) TransactionTemplate transactionTemplate,
            @Autowired(required = false) Clock clock,
            @Autowired(required = false) NotificationProperties notificationProperties) {
        this.recurringExpenseRepository = Objects.requireNonNull(
                recurringExpenseRepository, "recurringExpenseRepository must not be null");
        this.expenseRepository = Objects.requireNonNull(expenseRepository, "expenseRepository must not be null");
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
     * Processes all recurring expenses that are due on or before today.
     */
    @Scheduled(cron = "0 0 0 * * *", zone = "${app.notifications.zone:Asia/Kolkata}")
    public void processRecurringExpenses() {
        if (!running.compareAndSet(false, true)) {
            log.info("Skipping overlapping recurring expense run; another execution is already in progress.");
            return;
        }
        try {
            LocalDate cutoff = today();
            log.info("Processing due recurring expenses...");
            List<RecurringExpense> dueExpenses =
                    recurringExpenseRepository.findByNextDueDateLessThanEqual(cutoff);
            if (dueExpenses == null || dueExpenses.isEmpty()) {
                log.info("Finished processing recurring expenses. Processed 0 occurrences, 0 failures.");
                return;
            }

            int processedCount = 0;
            int failedCount = 0;
            for (RecurringExpense rec : dueExpenses) {
                if (rec == null || rec.getNextDueDate() == null) {
                    continue;
                }
                try {
                    processedCount += processInOwnTransaction(rec, cutoff);
                } catch (Exception itemEx) {
                    failedCount++;
                    log.error("CRITICAL: Failed to process recurring expense subscription id={} for userId={}: {}",
                            rec.getId(), rec.getUser() != null ? rec.getUser().getId() : "null",
                            LoggingUtils.sanitize(itemEx.getMessage()), itemEx);
                }
            }
            log.info("Finished processing recurring expenses. Processed {} occurrences, {} failures.",
                    processedCount, failedCount);
        } finally {
            running.set(false);
        }
    }

    private int processInOwnTransaction(RecurringExpense listed, LocalDate cutoff) {
        if (transactionTemplate == null) {
            return processOccurrences(listed, cutoff);
        }
        Integer created = transactionTemplate.execute(status ->
                recurringExpenseRepository.findById(listed.getId())
                        .map(rec -> processOccurrences(rec, cutoff))
                        .orElse(0));
        return created == null ? 0 : created;
    }

    /** Creates every missed occurrence of one subscription up to {@value #MAX_CATCHUP_OCCURRENCES}, keeping each occurrence's real due date. */
    private int processOccurrences(RecurringExpense rec, LocalDate cutoff) {
        int created = 0;
        while (rec.getNextDueDate() != null && !rec.getNextDueDate().isAfter(cutoff)) {
            if (created >= MAX_CATCHUP_OCCURRENCES) {
                log.error("Recurring expense id={} hit catch-up safety cap ({} occurrences); halting further catch-up in this run.",
                        rec.getId(), MAX_CATCHUP_OCCURRENCES);
                break;
            }
            Expense expense = new Expense();
            expense.setAmount(rec.getAmount());
            expense.setDescription(rec.getDescription() + " (Auto)");
            expense.setExpenseDate(rec.getNextDueDate());
            expense.setUser(rec.getUser());
            expense.setCategory(rec.getCategory());
            expense.setRecurring(true);
            expenseRepository.save(expense);
            LocalDate nextDate = nextOccurrence(rec);
            if (!nextDate.isAfter(rec.getNextDueDate())) {
                log.warn("Recurring expense {} next date {} is not after current due date {}",
                        rec.getId(), nextDate, rec.getNextDueDate());
                rec.setNextDueDate(rec.getNextDueDate().plusMonths(1));
            } else {
                rec.setNextDueDate(nextDate);
            }
            created++;
        }
        recurringExpenseRepository.save(rec);
        return created;
    }

    /**
     * Catches up on any missed recurring expenses when the application starts up.
     */
    @EventListener(ApplicationReadyEvent.class)
    public void onApplicationReady() {
        log.info("Application ready: running startup check for missed recurring expenses...");
        processRecurringExpenses();
    }

    private LocalDate nextOccurrence(RecurringExpense rec) {
        return RecurrenceFrequency
                .fromString(rec.getFrequency())
                .nextOccurrence(rec.getNextDueDate(), rec.getIntervalDays(), rec.getRecurrenceAnchor());
    }
}
