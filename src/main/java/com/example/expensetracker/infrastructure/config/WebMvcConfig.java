package com.example.expensetracker.infrastructure.config;

import com.example.expensetracker.infrastructure.security.ratelimit.RateLimitInterceptor;
import java.net.http.HttpClient;
import java.time.Clock;
import java.time.Duration;
import java.util.concurrent.TimeUnit;
import org.jspecify.annotations.NonNull;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.CacheControl;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.client.RestClient;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/**
 * Configures Spring MVC static resource caching, rate-limit interception,
 * non-redirecting outbound HTTP defaults, and a deterministic UTC {@link Clock}.
 */
@Configuration
public class WebMvcConfig implements WebMvcConfigurer {

    static final long MAX_STATIC_CACHE_SECONDS = 31_536_000L;
    static final long DEFAULT_CONNECT_TIMEOUT_SECONDS = 3L;
    static final long DEFAULT_READ_TIMEOUT_SECONDS = 6L;
    static final long MAX_HTTP_TIMEOUT_SECONDS = 60L;

    private static final String[] FRONTEND_LOCATIONS = {"file:frontend/", "classpath:/frontend/"};
    private static final String[] FRONTEND_AND_STATIC_LOCATIONS = {
            "file:frontend/", "classpath:/frontend/", "classpath:/static/"
    };
    private static final String[] MANIFEST_LOCATIONS = {
            "file:frontend/", "classpath:/static/", "classpath:/frontend/"
    };
    private static final String[] ROOT_META_LOCATIONS = {"file:frontend/", "classpath:/static/"};

    private final long staticMaxAgeSeconds;
    private final long connectTimeoutSeconds;
    private final long readTimeoutSeconds;
    private final ObjectProvider<RateLimitInterceptor> rateLimitInterceptorProvider;
    private final RateLimitInterceptor explicitRateLimitInterceptor;

    @Autowired
    public WebMvcConfig(
            @Value("${app.cache.static-max-age:86400}") long staticMaxAgeSeconds,
            @Value("${app.http.connect-timeout-seconds:3}") long connectTimeoutSeconds,
            @Value("${app.http.read-timeout-seconds:6}") long readTimeoutSeconds,
            ObjectProvider<RateLimitInterceptor> rateLimitInterceptorProvider) {
        this.staticMaxAgeSeconds = clampMaxAge(staticMaxAgeSeconds);
        this.connectTimeoutSeconds = clampTimeout(connectTimeoutSeconds, DEFAULT_CONNECT_TIMEOUT_SECONDS);
        this.readTimeoutSeconds = clampTimeout(readTimeoutSeconds, DEFAULT_READ_TIMEOUT_SECONDS);
        this.rateLimitInterceptorProvider = rateLimitInterceptorProvider;
        this.explicitRateLimitInterceptor = null;
    }

    WebMvcConfig(
            long staticMaxAgeSeconds,
            long connectTimeoutSeconds,
            long readTimeoutSeconds,
            RateLimitInterceptor rateLimitInterceptor) {
        this.staticMaxAgeSeconds = clampMaxAge(staticMaxAgeSeconds);
        this.connectTimeoutSeconds = clampTimeout(connectTimeoutSeconds, DEFAULT_CONNECT_TIMEOUT_SECONDS);
        this.readTimeoutSeconds = clampTimeout(readTimeoutSeconds, DEFAULT_READ_TIMEOUT_SECONDS);
        this.rateLimitInterceptorProvider = null;
        this.explicitRateLimitInterceptor = rateLimitInterceptor;
    }

    /** Executes {@code restClientBuilder} (rest client builder). */
    @Bean
    @ConditionalOnMissingBean
    public RestClient.Builder restClientBuilder() {
        JdkClientHttpRequestFactory requestFactory = new JdkClientHttpRequestFactory(createHttpClient());
        requestFactory.setReadTimeout(Duration.ofSeconds(readTimeoutSeconds));
        return RestClient.builder().requestFactory(requestFactory);
    }

    HttpClient createHttpClient() {
        return HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(connectTimeoutSeconds))
                .followRedirects(HttpClient.Redirect.NEVER)
                .build();
    }

    /** Executes {@code clock} (clock). */
    @Bean
    @ConditionalOnMissingBean
    public static Clock clock() {
        return Clock.systemUTC();
    }

    @Override
    public void addInterceptors(@NonNull InterceptorRegistry registry) {
        RateLimitInterceptor interceptor = explicitRateLimitInterceptor != null
                ? explicitRateLimitInterceptor
                : (rateLimitInterceptorProvider != null ? rateLimitInterceptorProvider.getIfAvailable() : null);
        if (interceptor != null) {
            registry.addInterceptor(interceptor)
                    .addPathPatterns("/api/**", "/lite/**");
        }
    }

    @Override
    public void addResourceHandlers(@NonNull ResourceHandlerRegistry registry) {
        boolean cacheResources = staticMaxAgeSeconds > 0;
        CacheControl staticCache = cacheResources
                ? CacheControl.maxAge(staticMaxAgeSeconds, TimeUnit.SECONDS)
                        .cachePublic()
                        .mustRevalidate()
                : CacheControl.noCache().mustRevalidate();
        CacheControl revalidateCache = CacheControl.noCache().mustRevalidate();

        registerHandler(registry, "/static/**", staticCache, cacheResources, "classpath:/static/");
        registerHandler(registry, "/frontend/**", revalidateCache, cacheResources, FRONTEND_LOCATIONS);
        registerHandler(registry, "/css/**", revalidateCache, cacheResources,
                "file:frontend/css/", "classpath:/frontend/css/");
        registerHandler(registry, "/js/**", revalidateCache, cacheResources,
                "file:frontend/js/", "classpath:/frontend/js/");
        registerHandler(registry, "/assets/**", staticCache, cacheResources,
                "file:frontend/assets/", "classpath:/frontend/assets/");
        registerHandler(registry, "/images/**", staticCache, cacheResources,
                "file:frontend/images/", "classpath:/frontend/images/");
        registerHandler(registry, "/favicon.ico", staticCache, cacheResources, FRONTEND_AND_STATIC_LOCATIONS);

        registerHandler(registry, "/sw.js", revalidateCache, cacheResources, FRONTEND_AND_STATIC_LOCATIONS);
        registerHandler(registry, "/frontend/sw.js", revalidateCache, cacheResources, FRONTEND_AND_STATIC_LOCATIONS);

        registerHandler(registry, "/*.html", revalidateCache, cacheResources, FRONTEND_LOCATIONS);
        registerHandler(registry, "/error/**", revalidateCache, cacheResources, "classpath:/static/error/");
        registerHandler(registry, "/manifest.json", revalidateCache, cacheResources, MANIFEST_LOCATIONS);
        registerHandler(registry, "/frontend/manifest.json", revalidateCache, cacheResources, MANIFEST_LOCATIONS);
        registerHandler(registry, "/robots.txt", revalidateCache, cacheResources, ROOT_META_LOCATIONS);
        registerHandler(registry, "/sitemap.xml", revalidateCache, cacheResources, ROOT_META_LOCATIONS);
    }

    long getStaticMaxAgeSeconds() {
        return staticMaxAgeSeconds;
    }

    long getConnectTimeoutSeconds() {
        return connectTimeoutSeconds;
    }

    long getReadTimeoutSeconds() {
        return readTimeoutSeconds;
    }

    private static void registerHandler(
            ResourceHandlerRegistry registry,
            String pattern,
            CacheControl cacheControl,
            boolean cacheResources,
            String... locations) {
        registry.addResourceHandler(pattern)
                .addResourceLocations(locations)
                .setCacheControl(cacheControl)
                .resourceChain(cacheResources);
    }

    private static long clampMaxAge(long seconds) {
        if (seconds <= 0) {
            return 0L;
        }
        return Math.min(seconds, MAX_STATIC_CACHE_SECONDS);
    }

    private static long clampTimeout(long seconds, long fallback) {
        if (seconds <= 0) {
            return fallback;
        }
        return Math.min(seconds, MAX_HTTP_TIMEOUT_SECONDS);
    }
}
