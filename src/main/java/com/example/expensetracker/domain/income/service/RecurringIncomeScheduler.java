package com.example.expensetracker.domain.income.service;

import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.cache.Cache;
import org.springframework.cache.CacheManager;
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
import com.example.expensetracker.domain.income.model.Income;
import com.example.expensetracker.domain.income.repository.IncomeRepository;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;

/**
 * Scheduled background service that processes recurring income streams
 * (salary, dividends, rental income, freelance retainers).
 *
 * @author Yogeshwaran
 * @version 1.1
 * @see Income
 */
@Slf4j
@Component
@SuppressWarnings("java:S6809")
public class RecurringIncomeScheduler {

    private static final int MAX_CATCHUP_OCCURRENCES = 366;

    private final IncomeRepository incomeRepository;
    private final TransactionTemplate transactionTemplate;
    private final CacheManager cacheManager;
    private final Clock clock;
    private final NotificationProperties notificationProperties;
    private final AtomicBoolean running = new AtomicBoolean(false);

    public RecurringIncomeScheduler(
            IncomeRepository incomeRepository,
            TransactionTemplate transactionTemplate,
            CacheManager cacheManager,
            Clock clock) {
        this(incomeRepository, transactionTemplate, cacheManager, clock, null);
    }

    @Autowired
    public RecurringIncomeScheduler(
            IncomeRepository incomeRepository,
            @Autowired(required = false) TransactionTemplate transactionTemplate,
            @Autowired(required = false) CacheManager cacheManager,
            @Autowired(required = false) Clock clock,
            @Autowired(required = false) NotificationProperties notificationProperties) {
        this.incomeRepository = Objects.requireNonNull(incomeRepository, "incomeRepository must not be null");
        this.transactionTemplate = transactionTemplate;
        this.cacheManager = cacheManager;
        this.clock = clock != null ? clock : Clock.systemUTC();
        this.notificationProperties = notificationProperties != null
                ? notificationProperties
                : NotificationProperties.defaults();
    }

    private LocalDate today() {
        return notificationProperties.today(clock);
    }

    private void evictCache(String cacheName, Long userId) {
        if (cacheManager == null || userId == null) {
            return;
        }
        Cache cache = cacheManager.getCache(cacheName);
        if (cache != null) {
            cache.evict(userId);
        }
    }

    /**
     * Processes all recurring income streams that are due on or before today.
     */
    @Scheduled(cron = "0 0 0 * * *", zone = "${app.notifications.zone:Asia/Kolkata}")
    public void processRecurringIncomes() {
        if (!running.compareAndSet(false, true)) {
            log.info("Skipping overlapping recurring income run; another execution is already in progress.");
            return;
        }
        try {
            LocalDate cutoff = today();
            log.info("Processing due recurring incomes...");
            List<Income> dueIncomes =
                    incomeRepository.findByIsRecurringTrueAndNextDueDateLessThanEqual(cutoff);
            if (dueIncomes == null || dueIncomes.isEmpty()) {
                log.info("Finished processing recurring incomes. Processed 0 occurrences, 0 failures.");
                return;
            }

            int processedCount = 0;
            int failedCount = 0;
            for (Income rec : dueIncomes) {
                if (rec == null || rec.getNextDueDate() == null) {
                    continue;
                }
                try {
                    int created = processInOwnTransaction(rec, cutoff);
                    processedCount += created;
                    if (created > 0) {
                        evictCache("userIncomes", rec.getUser() != null ? rec.getUser().getId() : null);
                    }
                } catch (Exception itemEx) {
                    failedCount++;
                    log.error("CRITICAL: Failed to process recurring income id={} for userId={}: {}",
                            rec.getId(), rec.getUser() != null ? rec.getUser().getId() : "null",
                            LoggingUtils.sanitize(itemEx.getMessage()), itemEx);
                }
            }
            log.info("Finished processing recurring incomes. Processed {} occurrences, {} failures.",
                    processedCount, failedCount);
        } finally {
            running.set(false);
        }
    }

    private int processInOwnTransaction(Income listed, LocalDate cutoff) {
        if (transactionTemplate == null) {
            return processOccurrences(listed, cutoff);
        }
        Integer created = transactionTemplate.execute(status ->
                incomeRepository.findById(listed.getId())
                        .map(rec -> processOccurrences(rec, cutoff))
                        .orElse(0));
        return created == null ? 0 : created;
    }

    private int processOccurrences(Income rec, LocalDate cutoff) {
        int created = 0;
        while (rec.getNextDueDate() != null && !rec.getNextDueDate().isAfter(cutoff)) {
            if (created >= MAX_CATCHUP_OCCURRENCES) {
                log.error("Recurring income id={} hit catch-up safety cap ({} occurrences); halting further catch-up in this run.",
                        rec.getId(), MAX_CATCHUP_OCCURRENCES);
                break;
            }
            Income concrete = new Income();
            concrete.setAmount(rec.getAmount());
            concrete.setSource(rec.getSource());
            String baseDesc = rec.getDescription() != null && !rec.getDescription().isBlank()
                    ? rec.getDescription() : rec.getSource();
            concrete.setDescription(baseDesc + " (Auto)");
            concrete.setIncomeDate(rec.getNextDueDate());
            concrete.setUser(rec.getUser());
            concrete.setIsRecurring(false);
            concrete.setKind(rec.getKind());
            incomeRepository.save(concrete);

            LocalDate nextDate = nextOccurrence(rec);
            if (!nextDate.isAfter(rec.getNextDueDate())) {
                log.warn("Recurring income {} next date {} is not after current due date {}",
                        rec.getId(), nextDate, rec.getNextDueDate());
                rec.setNextDueDate(rec.getNextDueDate().plusMonths(1));
            } else {
                rec.setNextDueDate(nextDate);
            }
            created++;
        }
        incomeRepository.save(rec);
        return created;
    }

    /**
     * Catches up on any missed recurring incomes when the application starts up.
     */
    @EventListener(ApplicationReadyEvent.class)
    public void onApplicationReady() {
        log.info("Application ready: running startup check for missed recurring incomes...");
        processRecurringIncomes();
    }

    private LocalDate nextOccurrence(Income rec) {
        return RecurrenceFrequency
                .fromString(rec.getFrequency())
                .nextOccurrence(rec.getNextDueDate(), rec.getIntervalDays(), rec.getIncomeDate());
    }
}
