package com.example.expensetracker.infrastructure.config;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.cache.Cache;
import org.springframework.cache.CacheManager;
import org.springframework.cache.caffeine.CaffeineCacheManager;
import org.springframework.cache.interceptor.CacheErrorHandler;
import org.springframework.context.annotation.Configuration;
import java.util.Set;
import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

@DisplayName("CacheConfig")
class CacheConfigTest {

    private final CacheConfig config = new CacheConfig();

    @Test
    @DisplayName("CACHE-002: registers all 4 static cache regions and rejects null values")
    void registersExpectedCacheRegionsAndRejectsNullValues() {
        CacheManager raw = config.cacheManager(500L, 10L);
        CaffeineCacheManager manager = assertInstanceOf(CaffeineCacheManager.class, raw);

        assertEquals(
                Set.of(
                        CacheConfig.USER_CATEGORIES,
                        CacheConfig.GLOBAL_CATEGORIES,
                        CacheConfig.BUDGET_STATUS,
                        CacheConfig.USER_INCOMES),
                Set.copyOf(manager.getCacheNames()));
        assertFalse(manager.isAllowNullValues());

        Cache categories = manager.getCache(CacheConfig.USER_CATEGORIES);
        assertNotNull(categories);
        categories.put("u1", "Food");
        assertEquals("Food", categories.get("u1", String.class));
        assertThrows(IllegalArgumentException.class, () -> categories.put("u2", null));
        // Unknown region must not be dynamically created
        assertNull(manager.getCache("unregisteredRegion"));
    }

    @Test
    @DisplayName("CACHE-002: validates maxSize and ttlMinutes bounds")
    void validatesCacheSizeAndTtlBounds() {
        assertThrows(IllegalArgumentException.class, () -> config.cacheManager(0L, 15L));
        assertThrows(IllegalArgumentException.class, () -> config.cacheManager(-10L, 15L));
        assertThrows(IllegalArgumentException.class, () -> config.cacheManager(100_001L, 15L));
        assertThrows(IllegalArgumentException.class, () -> config.cacheManager(100L, 0L));
        assertThrows(IllegalArgumentException.class, () -> config.cacheManager(100L, 1_441L));
    }

    @Test
    @DisplayName("CACHE-001: fail-open CacheErrorHandler absorbs GET/PUT/EVICT/CLEAR failures")
    void cacheErrorHandlerFailsOpen() {
        CacheErrorHandler handler = config.errorHandler();
        assertNotNull(handler);

        Cache cache = mock(Cache.class);
        when(cache.getName()).thenReturn(CacheConfig.USER_INCOMES);
        RuntimeException boom = new IllegalStateException("cache glitch\r\nforged");

        assertDoesNotThrow(() -> handler.handleCacheGetError(boom, cache, "user:123"));
        assertDoesNotThrow(() -> handler.handleCachePutError(boom, cache, "user:123", "secret-val"));
        assertDoesNotThrow(() -> handler.handleCacheEvictError(boom, cache, "user:123"));
        assertDoesNotThrow(() -> handler.handleCacheClearError(boom, cache));
        assertDoesNotThrow(() -> handler.handleCacheClearError(boom, null));
    }

    @Test
    @DisplayName("CACHE-003: disables proxyBeanMethods and defers CachingConfigurer.cacheManager() to @Bean")
    void disablesProxyBeanMethodsAndDoesNotDuplicateCacheManager() {
        Configuration annotation = CacheConfig.class.getAnnotation(Configuration.class);
        assertNotNull(annotation);
        assertFalse(annotation.proxyBeanMethods());
        assertNull(config.cacheManager(), "0-arg CachingConfigurer.cacheManager() should remain null so Spring uses the single @Bean");
    }
}
