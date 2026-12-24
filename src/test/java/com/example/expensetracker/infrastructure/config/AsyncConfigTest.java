package com.example.expensetracker.infrastructure.config;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.slf4j.MDC;
import org.springframework.aop.interceptor.AsyncUncaughtExceptionHandler;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.task.SimpleAsyncTaskExecutor;
import org.springframework.core.task.TaskExecutor;
import org.springframework.scheduling.TaskScheduler;
import org.springframework.scheduling.concurrent.SimpleAsyncTaskScheduler;
import java.lang.reflect.Method;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

@DisplayName("AsyncConfig")
class AsyncConfigTest {

    private final AsyncConfig config = new AsyncConfig();

    @AfterEach
    void clearMdc() {
        MDC.clear();
    }

    @Test
    @DisplayName("ASYNC-001 & ASYNC-002: taskExecutor enforces bounded concurrency, virtual threads, and propagates MDC")
    void taskExecutorBoundsConcurrencyAndPropagatesMdc() throws Exception {
        TaskExecutor raw = config.taskExecutor(16, 5_000L);
        SimpleAsyncTaskExecutor executor = assertInstanceOf(SimpleAsyncTaskExecutor.class, raw);
        assertEquals(16, executor.getConcurrencyLimit());

        MDC.put("requestId", "req-42");
        CountDownLatch done = new CountDownLatch(1);
        AtomicReference<String> observedMdc = new AtomicReference<>();
        AtomicReference<Boolean> isVirtual = new AtomicReference<>();

        executor.execute(() -> {
            observedMdc.set(MDC.get("requestId"));
            isVirtual.set(Thread.currentThread().isVirtual());
            done.countDown();
        });

        assertTrue(done.await(5, TimeUnit.SECONDS));
        assertEquals("req-42", observedMdc.get());
        assertEquals(Boolean.TRUE, isVirtual.get());
        executor.close();
    }

    @Test
    @DisplayName("ASYNC-002: mdcTaskDecorator restores previous MDC context after task completes")
    void mdcTaskDecoratorRestoresPreviousContext() {
        MDC.put("requestId", "caller-1");
        Runnable decorated = AsyncConfig.mdcTaskDecorator().decorate(() -> {
            assertEquals("caller-1", MDC.get("requestId"));
            MDC.put("requestId", "mutated-inside-task");
        });

        MDC.clear();
        decorated.run();
        assertNull(MDC.get("requestId"), "MDC must be cleared when worker had no prior context");
    }

    @Test
    @DisplayName("ASYNC-001 & ASYNC-003: taskScheduler enforces configured concurrency limit and rejects invalid limits")
    void taskSchedulerConfiguresLimitAndRejectsInvalidBounds() {
        TaskScheduler raw = config.taskScheduler(8, 2_000L);
        SimpleAsyncTaskScheduler scheduler = assertInstanceOf(SimpleAsyncTaskScheduler.class, raw);
        assertEquals(8, scheduler.getConcurrencyLimit());
        scheduler.close();

        assertThrows(IllegalArgumentException.class, () -> config.taskExecutor(0, 1_000L));
        assertThrows(IllegalArgumentException.class, () -> config.taskExecutor(-5, 1_000L));
        assertThrows(IllegalArgumentException.class, () -> config.taskExecutor(8, -1L));
        assertThrows(IllegalArgumentException.class, () -> config.taskScheduler(0, 1_000L));
        assertThrows(IllegalArgumentException.class, () -> config.taskScheduler(4, -10L));
    }

    @Test
    @DisplayName("ASYNC-002 & ASYNC-003: disables proxyBeanMethods and handles uncaught @Async exceptions safely")
    void disablesProxyBeanMethodsAndProvidesUncaughtHandler() throws Exception {
        Configuration annotation = AsyncConfig.class.getAnnotation(Configuration.class);
        assertNotNull(annotation);
        assertFalse(annotation.proxyBeanMethods());

        AsyncUncaughtExceptionHandler handler = config.getAsyncUncaughtExceptionHandler();
        assertNotNull(handler);
        Method sample = Object.class.getMethod("toString");
        assertDoesNotThrow(() -> handler.handleUncaughtException(
                new IllegalStateException("boom\r\nforged-line"), sample));
    }
}
