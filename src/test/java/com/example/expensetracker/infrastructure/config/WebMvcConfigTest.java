package com.example.expensetracker.infrastructure.config;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.example.expensetracker.infrastructure.security.ratelimit.RateLimitInterceptor;
import jakarta.servlet.ServletContext;
import java.net.http.HttpClient;
import java.time.Clock;
import java.time.Duration;
import java.time.ZoneOffset;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.context.ApplicationContext;
import org.springframework.context.support.StaticApplicationContext;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.Resource;
import org.springframework.mock.web.MockServletContext;
import org.springframework.web.servlet.handler.AbstractHandlerMapping;
import org.springframework.web.servlet.config.annotation.InterceptorRegistration;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry;
import org.springframework.web.servlet.handler.SimpleUrlHandlerMapping;
import org.springframework.web.servlet.resource.ResourceHttpRequestHandler;

/**
 * Unit tests for {@link WebMvcConfig}.
 */
class WebMvcConfigTest {

    @Test
    @DisplayName("clock() returns a deterministic UTC Clock")
    void clockReturnsUtc() {
        WebMvcConfig config = new WebMvcConfig(86400, 3, 6, (RateLimitInterceptor) null);

        Clock clock = config.clock();

        assertEquals(ZoneOffset.UTC, clock.getZone());
    }

    @Test
    @DisplayName("createHttpClient() disables automatic redirects and honors configured connect timeout")
    void httpClientDisablesRedirectsAndAppliesTimeout() {
        WebMvcConfig config = new WebMvcConfig(86400, 5, 10, (RateLimitInterceptor) null);

        HttpClient client = config.createHttpClient();

        assertEquals(HttpClient.Redirect.NEVER, client.followRedirects());
        assertEquals(Duration.ofSeconds(5), client.connectTimeout().orElseThrow());
        assertNotNull(config.restClientBuilder().build());
    }

    @Test
    @DisplayName("Cache max-age and HTTP timeouts are clamped to safe bounds")
    void cacheAndTimeoutValuesAreClamped() {
        WebMvcConfig negativeConfig = new WebMvcConfig(-10, 0, -5, (RateLimitInterceptor) null);
        assertEquals(0L, negativeConfig.getStaticMaxAgeSeconds());
        assertEquals(WebMvcConfig.DEFAULT_CONNECT_TIMEOUT_SECONDS, negativeConfig.getConnectTimeoutSeconds());
        assertEquals(WebMvcConfig.DEFAULT_READ_TIMEOUT_SECONDS, negativeConfig.getReadTimeoutSeconds());

        WebMvcConfig hugeConfig = new WebMvcConfig(999_999_999L, 500, 900, (RateLimitInterceptor) null);
        assertEquals(WebMvcConfig.MAX_STATIC_CACHE_SECONDS, hugeConfig.getStaticMaxAgeSeconds());
        assertEquals(WebMvcConfig.MAX_HTTP_TIMEOUT_SECONDS, hugeConfig.getConnectTimeoutSeconds());
        assertEquals(WebMvcConfig.MAX_HTTP_TIMEOUT_SECONDS, hugeConfig.getReadTimeoutSeconds());
    }

    @Test
    @DisplayName("addInterceptors registers RateLimitInterceptor on /api/** and /lite/** when present")
    void addInterceptorsRegistersRateLimiter() {
        RateLimitInterceptor interceptor = mock(RateLimitInterceptor.class);
        InterceptorRegistry registry = mock(InterceptorRegistry.class);
        InterceptorRegistration registration = mock(InterceptorRegistration.class);
        when(registry.addInterceptor(interceptor)).thenReturn(registration);

        WebMvcConfig config = new WebMvcConfig(86400, 3, 6, interceptor);
        config.addInterceptors(registry);

        verify(registry).addInterceptor(interceptor);
        verify(registration).addPathPatterns("/api/**", "/lite/**");
    }

    @Test
    @DisplayName("addInterceptors is a no-op when RateLimitInterceptor is absent")
    void addInterceptorsSkipsWhenRateLimiterAbsent() {
        InterceptorRegistry registry = mock(InterceptorRegistry.class);
        WebMvcConfig config = new WebMvcConfig(86400, 3, 6, (RateLimitInterceptor) null);

        config.addInterceptors(registry);

        verifyNoInteractions(registry);
    }

    @Test
    @DisplayName("/error/** handler is scoped strictly to classpath:/static/error/ and never file:frontend/")
    void errorResourceHandlerIsScopedToStaticErrorDirectory() {
        SimpleUrlHandlerMapping mapping = buildResourceMapping(86400);
        ResourceHttpRequestHandler errorHandler =
                (ResourceHttpRequestHandler) mapping.getUrlMap().get("/error/**");

        assertNotNull(errorHandler);
        List<Resource> locations = errorHandler.getLocations();
        assertEquals(1, locations.size());
        assertTrue(locations.getFirst() instanceof ClassPathResource);
        assertEquals("static/error/", ((ClassPathResource) locations.getFirst()).getPath());
        assertFalse(locations.stream().anyMatch(r -> r.getDescription().contains("frontend")));
    }

    @Test
    @DisplayName("Static assets use max-age when staticMaxAgeSeconds > 0 and no-cache when <= 0; /sw.js always revalidates")
    void resourceHandlersApplyExpectedCachePolicies() {
        SimpleUrlHandlerMapping prodMapping = buildResourceMapping(3600);
        ResourceHttpRequestHandler assetsProd =
                (ResourceHttpRequestHandler) prodMapping.getUrlMap().get("/assets/**");
        ResourceHttpRequestHandler swProd =
                (ResourceHttpRequestHandler) prodMapping.getUrlMap().get("/sw.js");

        assertNotNull(assetsProd);
        assertNotNull(swProd);
        assertTrue(assetsProd.getCacheControl().getHeaderValue().contains("max-age=3600"));
        assertTrue(assetsProd.getCacheControl().getHeaderValue().contains("public"));
        assertEquals("no-cache, must-revalidate", swProd.getCacheControl().getHeaderValue());

        SimpleUrlHandlerMapping devMapping = buildResourceMapping(0);
        ResourceHttpRequestHandler assetsDev =
                (ResourceHttpRequestHandler) devMapping.getUrlMap().get("/assets/**");
        assertNotNull(assetsDev);
        assertEquals("no-cache, must-revalidate", assetsDev.getCacheControl().getHeaderValue());
    }

    private static SimpleUrlHandlerMapping buildResourceMapping(long staticMaxAgeSeconds) {
        StaticApplicationContext appContext = new StaticApplicationContext();
        appContext.refresh();
        MockServletContext servletContext = new MockServletContext();
        ExposedResourceHandlerRegistry registry = new ExposedResourceHandlerRegistry(appContext, servletContext);

        WebMvcConfig config = new WebMvcConfig(staticMaxAgeSeconds, 3, 6, (RateLimitInterceptor) null);
        config.addResourceHandlers(registry);

        return (SimpleUrlHandlerMapping) registry.exposeHandlerMapping();
    }

    private static final class ExposedResourceHandlerRegistry extends ResourceHandlerRegistry {
        ExposedResourceHandlerRegistry(ApplicationContext applicationContext, ServletContext servletContext) {
            super(applicationContext, servletContext);
        }

        AbstractHandlerMapping exposeHandlerMapping() {
            return super.getHandlerMapping();
        }
    }
}
