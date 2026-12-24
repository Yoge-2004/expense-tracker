package com.example.expensetracker.infrastructure.config;

import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import com.github.benmanes.caffeine.cache.Caffeine;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.cache.Cache;
import org.springframework.cache.CacheManager;
import org.springframework.cache.annotation.CachingConfigurer;
import org.springframework.cache.annotation.EnableCaching;
import org.springframework.cache.caffeine.CaffeineCacheManager;
import org.springframework.cache.interceptor.CacheErrorHandler;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import java.time.Duration;

/**
 * Application-level cache configuration.
 *
 * <p>Uses Caffeine high-performance caching with configurable bounded maximum size and
 * time-to-live eviction to avoid unbounded JVM heap consumption while eliminating
 * round-trips for hot category and income reads. Configures a fail-open {@link CacheErrorHandler}
 * so transient cache failures degrade cleanly to database reads rather than HTTP 500s.</p>
 */
@Slf4j
@EnableCaching
@Configuration(proxyBeanMethods = false)
public class CacheConfig implements CachingConfigurer {

    public static final String USER_CATEGORIES = "userCategories";
    public static final String GLOBAL_CATEGORIES = "globalCategories";
    public static final String BUDGET_STATUS = "budgetStatus";
    public static final String USER_INCOMES = "userIncomes";

    static final long DEFAULT_MAX_SIZE = 2_000L;
    static final long MAX_ALLOWED_SIZE = 100_000L;
    static final long DEFAULT_TTL_MINUTES = 15L;
    static final long MAX_ALLOWED_TTL_MINUTES = 1_440L;

    /**
     * Declares all named caches used across the application with a bounded Caffeine backend.
     *
     * <p>Does not override {@link CachingConfigurer#cacheManager()} so Spring resolves this
     * single {@code @Bean} safely under {@code proxyBeanMethods = false}.</p>
     *
     * @param maxSize    maximum entries per cache region ({@code [1, 100_000]})
     * @param ttlMinutes write-expiry TTL in minutes ({@code [1, 1_440]})
     * @return a configured {@link CacheManager} with all required cache regions
     */
    @Bean
    public CacheManager cacheManager(
            @Value("${app.cache.max-size:" + DEFAULT_MAX_SIZE + "}") long maxSize,
            @Value("${app.cache.ttl-minutes:" + DEFAULT_TTL_MINUTES + "}") long ttlMinutes) {
        if (maxSize < 1 || maxSize > MAX_ALLOWED_SIZE) {
            throw new IllegalArgumentException(
                    "app.cache.max-size must be between 1 and " + MAX_ALLOWED_SIZE + ", got: " + maxSize);
        }
        if (ttlMinutes < 1 || ttlMinutes > MAX_ALLOWED_TTL_MINUTES) {
            throw new IllegalArgumentException(
                    "app.cache.ttl-minutes must be between 1 and " + MAX_ALLOWED_TTL_MINUTES + ", got: " + ttlMinutes);
        }
        CaffeineCacheManager manager = new CaffeineCacheManager(
                USER_CATEGORIES,
                GLOBAL_CATEGORIES,
                BUDGET_STATUS,
                USER_INCOMES
        );
        manager.setCaffeine(Caffeine.newBuilder()
                .maximumSize(maxSize)
                .expireAfterWrite(Duration.ofMinutes(ttlMinutes))
                .recordStats());
        manager.setAllowNullValues(false);
        return manager;
    }

    /**
     * Fail-open cache error handler that logs sanitized diagnostics without leaking raw
     * cache keys or values, preventing cache errors from turning into user-facing failures.
     */
    @Override
    public CacheErrorHandler errorHandler() {
        return new CacheErrorHandler() {
            @Override
            public void handleCacheGetError(RuntimeException exception, Cache cache, Object key) {
                logCacheError("GET", cache, exception);
            }

            @Override
            public void handleCachePutError(RuntimeException exception, Cache cache, Object key, Object value) {
                logCacheError("PUT", cache, exception);
            }

            @Override
            public void handleCacheEvictError(RuntimeException exception, Cache cache, Object key) {
                logCacheError("EVICT", cache, exception);
            }

            @Override
            public void handleCacheClearError(RuntimeException exception, Cache cache) {
                logCacheError("CLEAR", cache, exception);
            }
        };
    }

    private static void logCacheError(String operation, Cache cache, RuntimeException exception) {
        String cacheName = cache == null ? "unknown" : LoggingUtils.sanitize(cache.getName());
        String message = exception == null ? "unknown error" : LoggingUtils.sanitize(exception.getMessage());
        log.warn("Cache {} failed on region '{}'; failing open: {}", operation, cacheName, message);
    }
}
