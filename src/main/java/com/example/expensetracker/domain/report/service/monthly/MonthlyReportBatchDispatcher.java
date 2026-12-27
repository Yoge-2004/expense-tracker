package com.example.expensetracker.domain.report.service.monthly;

import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.concurrent.Executor;
import java.util.concurrent.atomic.AtomicInteger;

import com.example.expensetracker.domain.report.repository.MonthlyReportLogRepository;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.repository.UserRepository;
import com.example.expensetracker.infrastructure.concurrent.BoundedFanOut;
import com.example.expensetracker.infrastructure.exception.EmailDeliveryException;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;

/**
 * Package-private period validator and paginated per-user transactional batch dispatcher for
 * {@link MonthlyReportServiceImpl}.
 */
@Slf4j
final class MonthlyReportBatchDispatcher {

    /** Users read per query by the automated catch-up job. */
    private static final int USER_PAGE_SIZE = 200;

    @FunctionalInterface
    interface ReportSender {
        void send(Long userId, int year, int month);
    }

    private MonthlyReportBatchDispatcher() {
    }

    static void validatePeriod(Long userId, int year, int month) {
        if (userId == null) {
            throw new IllegalArgumentException("User ID cannot be null");
        }
        if (month < 1 || month > 12) {
            throw new IllegalArgumentException("Month must be between 1 and 12 (got " + month + ")");
        }
        if (year < 1900 || year > 2100) {
            throw new IllegalArgumentException("Year must be between 1900 and 2100 (got " + year + ")");
        }
    }

    static int dispatchPendingReports(
            UserRepository userRepository,
            MonthlyReportLogRepository reportLogRepository,
            PlatformTransactionManager transactionManager,
            Executor executor,
            int concurrency,
            int year,
            int month,
            ReportSender sender) {
        AtomicInteger sentCount = new AtomicInteger(0);
        try {
            Pageable pageable = PageRequest.of(0, USER_PAGE_SIZE, Sort.by("id"));
            Page<User> page;
            do {
                page = userRepository.findAll(pageable);
                BoundedFanOut.forEach(page.getContent(), concurrency, executor, u -> {
                    try {
                        boolean alreadySent = reportLogRepository
                                .existsByUserAndReportYearAndReportMonthAndSentSuccessfullyTrue(u, year, month);
                        if (!alreadySent && sendInOwnTransaction(transactionManager, u.getId(), year, month, sender)) {
                            sentCount.incrementAndGet();
                        }
                    } catch (Exception e) {
                        log.error("Error processing automated monthly report catch-up for user {}", u.getId(), e);
                    }
                });
                pageable = page.nextPageable();
            } while (page.hasNext());
        } catch (Exception e) {
            log.warn("Could not query users for automated monthly reports: {}", LoggingUtils.sanitize(e.getMessage()));
        }
        return sentCount.get();
    }

    private static boolean sendInOwnTransaction(
            PlatformTransactionManager transactionManager,
            Long userId,
            int year,
            int month,
            ReportSender sender) {
        TransactionTemplate template = new TransactionTemplate(transactionManager);
        return Boolean.TRUE.equals(template.execute(_ -> {
            try {
                sender.send(userId, year, month);
                return true;
            } catch (EmailDeliveryException e) {
                log.warn("Monthly report not delivered to userId={}: {}", userId, e.getMessage());
                return false;
            }
        }));
    }
}
