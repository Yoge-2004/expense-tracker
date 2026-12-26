package com.example.expensetracker.domain.admin.service.audit;

import java.math.BigDecimal;
import java.sql.Connection;
import java.time.Clock;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Objects;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.Executor;
import java.util.concurrent.locks.ReentrantLock;
import javax.sql.DataSource;

import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.core.task.TaskExecutor;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.example.expensetracker.domain.admin.dto.ops.AdminSummaryMetricsDto;
import com.example.expensetracker.domain.admin.dto.ops.AdminVolumeTrendDto;
import com.example.expensetracker.domain.admin.model.PlatformDailyMetrics;
import com.example.expensetracker.domain.admin.repository.PlatformDailyMetricsRepository;
import com.example.expensetracker.domain.expense.repository.ExpenseRepository;
import com.example.expensetracker.domain.income.repository.IncomeRepository;
import com.example.expensetracker.domain.user.repository.UserRepository;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;

/**
 * High-performance metrics service using asynchronous background rollups
 * and in-memory caching to guarantee zero latency penalty on OLTP queries.
 *
 * @author Yogeshwaran
 */
@Slf4j
@Service
public class AdminMetricsServiceImpl implements AdminMetricsService {

    private final UserRepository userRepository;
    private final ExpenseRepository expenseRepository;
    private final IncomeRepository incomeRepository;
    private final PlatformDailyMetricsRepository dailyMetricsRepository;
    private final DataSource dataSource;
    private final ObjectProvider<AdminMetricsService> selfProvider;
    private final TaskExecutor taskExecutor;
    private final Clock clock;
    private final ReentrantLock refreshLock = new ReentrantLock();

    @Value("${spring.threads.virtual.enabled:false}")
    private boolean virtualThreadsConfigured;

    private volatile AdminSummaryMetricsDto cachedSummary;

    @Autowired
    public AdminMetricsServiceImpl(
            UserRepository userRepository,
            ExpenseRepository expenseRepository,
            IncomeRepository incomeRepository,
            PlatformDailyMetricsRepository dailyMetricsRepository,
            DataSource dataSource,
            ObjectProvider<AdminMetricsService> selfProvider,
            @Autowired(required = false) TaskExecutor taskExecutor,
            ObjectProvider<Clock> clockProvider) {
        this(userRepository, expenseRepository, incomeRepository, dailyMetricsRepository, dataSource,
                selfProvider, taskExecutor,
                clockProvider != null ? clockProvider.getIfAvailable(Clock::systemUTC) : Clock.systemUTC());
    }

    public AdminMetricsServiceImpl(
            UserRepository userRepository,
            ExpenseRepository expenseRepository,
            IncomeRepository incomeRepository,
            PlatformDailyMetricsRepository dailyMetricsRepository,
            DataSource dataSource,
            ObjectProvider<AdminMetricsService> selfProvider,
            TaskExecutor taskExecutor) {
        this(userRepository, expenseRepository, incomeRepository, dailyMetricsRepository, dataSource,
                selfProvider, taskExecutor, Clock.systemUTC());
    }

    AdminMetricsServiceImpl(
            UserRepository userRepository,
            ExpenseRepository expenseRepository,
            IncomeRepository incomeRepository,
            PlatformDailyMetricsRepository dailyMetricsRepository,
            DataSource dataSource,
            ObjectProvider<AdminMetricsService> selfProvider,
            TaskExecutor taskExecutor,
            Clock clock) {
        this.userRepository = Objects.requireNonNull(userRepository, "userRepository must not be null");
        this.expenseRepository = Objects.requireNonNull(expenseRepository, "expenseRepository must not be null");
        this.incomeRepository = Objects.requireNonNull(incomeRepository, "incomeRepository must not be null");
        this.dailyMetricsRepository = Objects.requireNonNull(dailyMetricsRepository, "dailyMetricsRepository must not be null");
        this.dataSource = Objects.requireNonNull(dataSource, "dataSource must not be null");
        this.selfProvider = selfProvider;
        this.taskExecutor = taskExecutor;
        this.clock = clock != null ? clock : Clock.systemUTC();
    }

    /** Executes {@code onApplicationReady} (on application ready). */
    @EventListener(ApplicationReadyEvent.class)
    public void onApplicationReady() {
        log.info("Initializing AdminMetricsService with initial pre-aggregation rollup");
        try {
            refreshViaProxy();
        } catch (Exception e) {
            log.warn("Deferred initial admin metrics aggregation: {}", LoggingUtils.sanitize(e.getMessage()));
        }
    }

    /**
     * Re-aggregates metrics every 5 minutes in a background task.
     */
    @Scheduled(fixedRate = 300000, initialDelay = 60000)
    @Transactional
    @Override
    public void refreshMetrics() {
        long startNanos = System.nanoTime();
        Executor executor = taskExecutor != null ? taskExecutor : Runnable::run;

        CompletableFuture<Long> totalUsersFuture = CompletableFuture.supplyAsync(userRepository::count, executor);
        CompletableFuture<Long> lockedUsersFuture = CompletableFuture.supplyAsync(() -> userRepository.countByAccountLocked(true), executor);
        CompletableFuture<Long> totalExpensesCountFuture = CompletableFuture.supplyAsync(expenseRepository::count, executor);
        CompletableFuture<BigDecimal> totalExpensesAmountFuture = CompletableFuture.supplyAsync(expenseRepository::sumTotalExpensesAmount, executor);
        CompletableFuture<BigDecimal> totalIncomesAmountFuture = CompletableFuture.supplyAsync(incomeRepository::sumTotalIncomesAmount, executor);

        CompletableFuture.allOf(
                totalUsersFuture, lockedUsersFuture, totalExpensesCountFuture,
                totalExpensesAmountFuture, totalIncomesAmountFuture
        ).join();

        long totalUsers = totalUsersFuture.join();
        long lockedUsers = lockedUsersFuture.join();
        long totalExpensesCount = totalExpensesCountFuture.join();
        BigDecimal totalExpensesAmount = Objects.requireNonNullElse(totalExpensesAmountFuture.join(), BigDecimal.ZERO);
        BigDecimal totalIncomesAmount = Objects.requireNonNullElse(totalIncomesAmountFuture.join(), BigDecimal.ZERO);

        long activeUsers = Math.max(0L, totalUsers - lockedUsers);

        String dbType = "Unknown";
        String dbStatus = "HEALTHY";
        try (Connection conn = dataSource.getConnection()) {
            dbType = conn.getMetaData().getDatabaseProductName();
        } catch (Exception e) {
            log.warn("Database health probe failed during metrics refresh: {}", LoggingUtils.sanitize(e.getMessage()));
            dbStatus = "DEGRADED (" + e.getClass().getSimpleName() + ")";
        }

        LocalDate today = LocalDate.now(clock);
        LocalDateTime now = LocalDateTime.now(clock);

        // Upsert into platform_daily_metrics
        PlatformDailyMetrics daily = dailyMetricsRepository.findById(today)
                .orElseGet(() -> PlatformDailyMetrics.builder().metricDate(today).build());
        daily.setTotalUsers(totalUsers);
        daily.setActiveUsers(activeUsers);
        daily.setTotalExpensesCount(totalExpensesCount);
        daily.setTotalExpensesAmount(totalExpensesAmount);
        daily.setTotalIncomesAmount(totalIncomesAmount);
        daily.setUpdatedAt(now);
        dailyMetricsRepository.save(daily);

        cachedSummary = new AdminSummaryMetricsDto(
                totalUsers,
                lockedUsers,
                totalExpensesCount,
                totalExpensesAmount,
                totalIncomesAmount,
                activeUsers,
                dbStatus,
                dbType,
                virtualThreadsConfigured,
                now
        );

        long duration = (System.nanoTime() - startNanos) / 1_000_000;
        log.debug("Admin metrics pre-aggregation completed in {}ms: users={}, expenses={}",
                duration, totalUsers, totalExpensesCount);
    }

    @Override
    public AdminSummaryMetricsDto getSummaryMetrics() {
        AdminSummaryMetricsDto summary = cachedSummary;
        if (summary == null) {
            refreshLock.lock();
            try {
                summary = cachedSummary;
                if (summary == null) {
                    refreshViaProxy();
                    summary = cachedSummary;
                }
            } finally {
                refreshLock.unlock();
            }
        }
        return summary;
    }

    private void refreshViaProxy() {
        AdminMetricsService proxy = selfProvider != null ? selfProvider.getIfAvailable() : null;
        if (proxy != null) {
            proxy.refreshMetrics();
        } else {
            refreshMetrics();
        }
    }

    @Override
    @Transactional(readOnly = true)
    public List<AdminVolumeTrendDto> getVolumeTrends(int days) {
        int clampedDays = (days <= 0 || days > 365) ? 30 : days;
        LocalDate today = LocalDate.now(clock);
        LocalDate startDate = today.minusDays(clampedDays);
        List<PlatformDailyMetrics> metrics = dailyMetricsRepository.findTrendsSince(startDate);
        if (metrics == null) {
            metrics = List.of();
        }

        AdminSummaryMetricsDto summary = cachedSummary;
        if (metrics.isEmpty() && summary != null) {
            // Provide current point if historical table is newly initialized
            return List.of(new AdminVolumeTrendDto(
                    today,
                    summary.totalUsers(),
                    summary.totalExpensesCount(),
                    summary.totalExpensesAmount(),
                    summary.totalIncomesAmount()
            ));
        }

        return metrics.stream()
                .filter(Objects::nonNull)
                .map(m -> new AdminVolumeTrendDto(
                        m.getMetricDate(),
                        m.getTotalUsers(),
                        m.getTotalExpensesCount(),
                        m.getTotalExpensesAmount(),
                        m.getTotalIncomesAmount()
                ))
                .toList();
    }
}
