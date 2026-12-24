package com.example.expensetracker.infrastructure.config;

import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import lombok.extern.slf4j.Slf4j;
import org.slf4j.MDC;
import org.springframework.aop.interceptor.AsyncUncaughtExceptionHandler;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.task.SimpleAsyncTaskExecutor;
import org.springframework.core.task.TaskDecorator;
import org.springframework.core.task.TaskExecutor;
import org.springframework.scheduling.TaskScheduler;
import org.springframework.scheduling.annotation.AsyncConfigurer;
import org.springframework.scheduling.annotation.EnableAsync;
import org.springframework.scheduling.concurrent.SimpleAsyncTaskScheduler;
import java.util.Map;

/**
 * Virtual-thread task executor and scheduler configuration for asynchronous and background workloads.
 *
 * <p>Enforces bounded concurrency and graceful shutdown timeouts on both async and scheduled
 * virtual-thread pools so background bursts cannot exhaust the database connection pool, propagates
 * SLF4J MDC context across virtual threads, and provides sanitized uncaught-exception logging.</p>
 */
@Slf4j
@Configuration(proxyBeanMethods = false)
@EnableAsync
public class AsyncConfig implements AsyncConfigurer {

    static final int DEFAULT_ASYNC_CONCURRENCY_LIMIT = 32;
    static final int DEFAULT_SCHEDULER_CONCURRENCY_LIMIT = 10;
    static final long DEFAULT_TERMINATION_TIMEOUT_MS = 10_000L;

    @Bean
    public TaskExecutor taskExecutor(
            @Value("${app.async.concurrency-limit:" + DEFAULT_ASYNC_CONCURRENCY_LIMIT + "}") int concurrencyLimit,
            @Value("${app.async.termination-timeout-ms:" + DEFAULT_TERMINATION_TIMEOUT_MS + "}") long terminationTimeoutMs) {
        validateLimits(concurrencyLimit, terminationTimeoutMs, "Async task executor");
        SimpleAsyncTaskExecutor executor = new SimpleAsyncTaskExecutor("async-vt-");
        executor.setVirtualThreads(true);
        executor.setConcurrencyLimit(concurrencyLimit);
        executor.setTaskTerminationTimeout(terminationTimeoutMs);
        executor.setTaskDecorator(mdcTaskDecorator());
        return executor;
    }

    @Bean
    public TaskScheduler taskScheduler(
            @Value("${app.async.scheduler-concurrency-limit:" + DEFAULT_SCHEDULER_CONCURRENCY_LIMIT + "}") int concurrencyLimit,
            @Value("${app.async.termination-timeout-ms:" + DEFAULT_TERMINATION_TIMEOUT_MS + "}") long terminationTimeoutMs) {
        validateLimits(concurrencyLimit, terminationTimeoutMs, "Task scheduler");
        SimpleAsyncTaskScheduler scheduler = new SimpleAsyncTaskScheduler();
        scheduler.setVirtualThreads(true);
        scheduler.setThreadNamePrefix("sched-vt-");
        scheduler.setConcurrencyLimit(concurrencyLimit);
        scheduler.setTaskTerminationTimeout(terminationTimeoutMs);
        scheduler.setErrorHandler(t -> log.error(
                "Unhandled exception in scheduled task: {}",
                LoggingUtils.sanitize(t.getMessage()),
                t));
        return scheduler;
    }

    @Override
    public AsyncUncaughtExceptionHandler getAsyncUncaughtExceptionHandler() {
        return (ex, method, params) -> log.error(
                "Unhandled exception in @Async method {}.{}: {}",
                method.getDeclaringClass().getSimpleName(),
                method.getName(),
                LoggingUtils.sanitize(ex.getMessage()),
                ex);
    }

    static TaskDecorator mdcTaskDecorator() {
        return runnable -> {
            Map<String, String> callerContext = MDC.getCopyOfContextMap();
            return () -> {
                Map<String, String> previous = MDC.getCopyOfContextMap();
                try {
                    if (callerContext != null) {
                        MDC.setContextMap(callerContext);
                    } else {
                        MDC.clear();
                    }
                    runnable.run();
                } finally {
                    if (previous != null) {
                        MDC.setContextMap(previous);
                    } else {
                        MDC.clear();
                    }
                }
            };
        };
    }

    private static void validateLimits(int concurrencyLimit, long terminationTimeoutMs, String label) {
        if (concurrencyLimit < 1) {
            throw new IllegalArgumentException(label + " concurrencyLimit must be >= 1, got: " + concurrencyLimit);
        }
        if (terminationTimeoutMs < 0) {
            throw new IllegalArgumentException(label + " terminationTimeoutMs must be >= 0, got: " + terminationTimeoutMs);
        }
    }
}
