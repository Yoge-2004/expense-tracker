package com.example.expensetracker.performance;

import com.example.expensetracker.domain.expense.model.Category;
import com.example.expensetracker.domain.expense.model.Expense;
import com.example.expensetracker.domain.income.model.Income;
import com.example.expensetracker.domain.income.model.IncomeKind;
import com.example.expensetracker.domain.report.service.executive.excel.ExecutiveExcelReportGenerator;
import com.example.expensetracker.domain.report.service.executive.ExecutiveReportData;
import com.example.expensetracker.domain.report.service.executive.ExecutiveReportDateRange;
import com.example.expensetracker.domain.user.model.Role;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.infrastructure.exception.RateLimitExceededException;
import com.example.expensetracker.infrastructure.security.jwt.JwtService;
import com.example.expensetracker.infrastructure.security.bruteforce.LoginAttemptGuard;
import com.example.expensetracker.infrastructure.security.ratelimit.RateLimiterServiceImpl;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;

import java.io.ByteArrayInputStream;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.*;

/**
 * Backend Performance, Memory-Bound, Multi-Threaded Stress, and Load Test Suite.
 * Validates throughput SLAs, bounded in-memory tracking structures, exact rate-limit
 * quota enforcement under contention, and heavy report generation stability.
 */
@SpringBootTest
@ActiveProfiles("test")
class BackendPerformanceMemoryAndStressTest {

    private static final Clock FIXED_CLOCK = Clock.fixed(Instant.parse("2026-12-20T12:00:00Z"), ZoneOffset.UTC);

    @Autowired
    private JwtService jwtService;

    @Autowired
    private LoginAttemptGuard loginAttemptGuard;

    @Test
    @DisplayName("RateLimiter enforces exact quota and memory ceiling under 16-thread 32,000-op flood")
    void rateLimiterStressAndMemoryCap() throws Exception {
        RateLimiterServiceImpl limiter = new RateLimiterServiceImpl();
        int threads = 16;
        int opsPerThread = 2_000;
        ExecutorService pool = Executors.newFixedThreadPool(threads);
        CountDownLatch start = new CountDownLatch(1);
        CountDownLatch done = new CountDownLatch(threads);
        AtomicInteger errors = new AtomicInteger(0);
        AtomicInteger hotAllowed = new AtomicInteger(0);
        AtomicInteger hotRejected = new AtomicInteger(0);

        long t0 = System.nanoTime();
        for (int t = 0; t < threads; t++) {
            final int tid = t;
            pool.submit(() -> {
                try {
                    start.await();
                    for (int i = 0; i < opsPerThread; i++) {
                        // Flood distinct keys to stress memory eviction
                        limiter.tryAcquire("flood:" + tid + ":" + i, 5, Duration.ofMinutes(5));
                        // Simultaneously hammer one hot key (16 * 12 = 192 attempts against quota 50)
                        if (i < 12) {
                            if (limiter.tryAcquire("hot:target", 50, Duration.ofMinutes(5))) {
                                hotAllowed.incrementAndGet();
                            } else {
                                hotRejected.incrementAndGet();
                            }
                        }
                    }
                } catch (Throwable ex) {
                    errors.incrementAndGet();
                } finally {
                    done.countDown();
                }
            });
        }

        start.countDown();
        assertTrue(done.await(15, TimeUnit.SECONDS), "RateLimiter stress timed out");
        pool.shutdown();
        long elapsedMs = TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - t0);

        assertEquals(0, errors.get(), "Unexpected exceptions under concurrent flood");
        assertTrue(limiter.trackedKeys() <= RateLimiterServiceImpl.MAX_TRACKED_KEYS,
                "Memory cap breached: trackedKeys=" + limiter.trackedKeys());
        assertEquals(50, hotAllowed.get(), "Exact quota must be enforced under contention");
        assertEquals(threads * 12 - 50, hotRejected.get(), "Excess requests must all be rejected");
        assertTrue(elapsedMs < 10_000, "32,000 rate-limit ops exceeded 10s SLA: " + elapsedMs + "ms");
    }

    @Test
    @DisplayName("LoginAttemptGuard isolates attacker lockout from clean IPs under 16-thread contention")
    void loginAttemptGuardConcurrentIsolationStress() throws Exception {
        String attackerIp = "203.0.113.99-" + System.nanoTime();
        String cleanIp = "198.51.100.10-" + System.nanoTime();
        int threads = 16;
        ExecutorService pool = Executors.newFixedThreadPool(threads);
        CountDownLatch start = new CountDownLatch(1);
        CountDownLatch done = new CountDownLatch(threads);
        AtomicInteger unexpectedErrors = new AtomicInteger(0);

        for (int t = 0; t < threads; t++) {
            final int tid = t;
            pool.submit(() -> {
                try {
                    start.await();
                    for (int i = 0; i < 5; i++) {
                        loginAttemptGuard.recordFailure(attackerIp);
                        loginAttemptGuard.checkAllowed(cleanIp + ":" + tid);
                    }
                } catch (Throwable ex) {
                    unexpectedErrors.incrementAndGet();
                } finally {
                    done.countDown();
                }
            });
        }

        start.countDown();
        assertTrue(done.await(10, TimeUnit.SECONDS));
        pool.shutdown();

        assertEquals(0, unexpectedErrors.get());
        assertThrows(RateLimitExceededException.class, () -> loginAttemptGuard.checkAllowed(attackerIp));
        assertDoesNotThrow(() -> loginAttemptGuard.checkAllowed(cleanIp));
    }

    @Test
    @DisplayName("JwtService sustains 2,000 concurrent sign/verify cycles and rejects tampered tokens")
    void jwtConcurrentThroughputAndTamperRejection() throws Exception {
        int threads = 8;
        int tokensPerThread = 250;
        ExecutorService pool = Executors.newFixedThreadPool(threads);
        CountDownLatch start = new CountDownLatch(1);
        CountDownLatch done = new CountDownLatch(threads);
        AtomicInteger failures = new AtomicInteger(0);

        long t0 = System.nanoTime();
        for (int t = 0; t < threads; t++) {
            final int tid = t;
            pool.submit(() -> {
                try {
                    start.await();
                    for (int i = 0; i < tokensPerThread; i++) {
                        String email = "load_" + tid + "_" + i + "@test.com";
                        long uid = (long) (tid * 1000 + i + 1);
                        org.springframework.security.core.userdetails.UserDetails ud =
                                org.springframework.security.core.userdetails.User
                                        .withUsername(email)
                                        .password("encoded")
                                        .roles("USER")
                                        .build();
                        String token = jwtService.generateToken(uid, email);
                        if (!email.equals(jwtService.extractUsername(token)) || !jwtService.isTokenValid(token, ud)) {
                            failures.incrementAndGet();
                        }
                        // Tamper last signature character -> must NOT validate
                        String tampered = token.substring(0, token.length() - 1)
                                + (token.endsWith("A") ? "B" : "A");
                        try {
                            if (jwtService.isTokenValid(tampered, ud)) {
                                failures.incrementAndGet();
                            }
                        } catch (Exception expected) {
                            // SignatureException / MalformedJwtException expected
                        }
                    }
                } catch (Throwable ex) {
                    failures.incrementAndGet();
                } finally {
                    done.countDown();
                }
            });
        }

        start.countDown();
        assertTrue(done.await(20, TimeUnit.SECONDS), "JWT load test timed out");
        pool.shutdown();
        long elapsedMs = TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - t0);

        assertEquals(0, failures.get(), "JWT sign/verify or tamper-rejection failures detected");
        assertTrue(elapsedMs < 15_000, "2,000 concurrent JWT cycles exceeded 15s SLA: " + elapsedMs + "ms");
    }

    @Test
    @DisplayName("ExecutiveExcelReportGenerator builds 5x500-row workbooks within SLA and bounded font cache")
    void executiveExcelHighVolumePerformanceAndMemoryStability() throws Exception {
        Category food = Category.builder().id(1L).name("Food & Dining").build();
        Category travel = Category.builder().id(2L).name("Travel").build();
        List<Expense> expenses = new ArrayList<>(500);
        List<Income> incomes = new ArrayList<>(100);
        LocalDate baseDate = LocalDate.of(2026, 12, 1);

        for (int i = 0; i < 500; i++) {
            expenses.add(Expense.builder()
                    .id((long) (i + 1))
                    .amount(new BigDecimal("125.50"))
                    .description(i % 25 == 0 ? "=CMD|' /C calc'!A0" : "Merchant #" + i)
                    .expenseDate(baseDate.plusDays(i % 28))
                    .category(i % 2 == 0 ? food : travel)
                    .build());
        }
        for (int i = 0; i < 100; i++) {
            incomes.add(Income.builder()
                    .id((long) (i + 1))
                    .amount(new BigDecimal("1500.00"))
                    .source("Salary Batch #" + i)
                    .incomeDate(baseDate.plusDays(i % 28))
                    .kind(IncomeKind.SALARY.name())
                    .build());
        }

        ExecutiveReportData data = new ExecutiveReportData(
                expenses, incomes, List.of(), List.of(), List.of(), List.of());
        ExecutiveReportDateRange range = new ExecutiveReportDateRange(baseDate, LocalDate.of(2026, 12, 31));
        ExecutiveExcelReportGenerator generator = new ExecutiveExcelReportGenerator(FIXED_CLOCK);

        long t0 = System.nanoTime();
        for (int run = 0; run < 5; run++) {
            byte[] xlsx = generator.generate(data, range, "INR", "PerfUser");
            assertTrue(xlsx.length > 5_000, "Generated workbook unexpectedly small");
            // Verify ZIP magic header (PK\x03\x04) and bounded font table
            assertEquals('P', (char) xlsx[0]);
            assertEquals('K', (char) xlsx[1]);
            try (XSSFWorkbook wb = new XSSFWorkbook(new ByteArrayInputStream(xlsx))) {
                assertTrue(wb.getNumberOfSheets() >= 4);
                assertTrue(wb.getNumberOfFonts() < 20, "Font table explosion: " + wb.getNumberOfFonts());
            }
        }
        long elapsedMs = TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - t0);
        assertTrue(elapsedMs < 20_000, "5x500-row executive XLSX generation exceeded 20s SLA: " + elapsedMs + "ms");
    }
}
