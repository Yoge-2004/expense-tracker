package com.example.expensetracker.infrastructure.config;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.jspecify.annotations.NonNull;
import org.springframework.http.CacheControl;
import org.springframework.web.client.RestClient;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;
import java.util.concurrent.TimeUnit;

import com.example.expensetracker.infrastructure.security.RateLimitInterceptor;



/**
 * WebMvc configuration that adds cache-control headers for static resources
 * served by Spring Boot, and configures resource handlers for frontend assets.
 *
 * <p>Static assets (CSS, JS, images, fonts) receive public cache headers so
 * browsers and CDNs can serve them from cache, dramatically reducing latency
 * for repeat visitors to the Hugging Face Spaces deployment.</p>
 *
 * <p>Also registers the {@link RateLimitInterceptor} for protecting API routes
 * against brute-force and request flooding attacks.</p>
 */
@Configuration
public class WebMvcConfig implements WebMvcConfigurer {

    private final long staticMaxAgeSeconds;
    private final RateLimitInterceptor rateLimitInterceptor;

    public WebMvcConfig(
            @Value("${app.cache.static-max-age:86400}") long staticMaxAgeSeconds,
            @Autowired(required = false) RateLimitInterceptor rateLimitInterceptor) {
        this.staticMaxAgeSeconds = staticMaxAgeSeconds;
        this.rateLimitInterceptor = rateLimitInterceptor;
    }

    @Bean
    @ConditionalOnMissingBean
    public RestClient.Builder restClientBuilder() {
        org.springframework.http.client.SimpleClientHttpRequestFactory requestFactory =
                new org.springframework.http.client.SimpleClientHttpRequestFactory();
        requestFactory.setConnectTimeout(java.time.Duration.ofSeconds(3));
        requestFactory.setReadTimeout(java.time.Duration.ofSeconds(6));
        return RestClient.builder().requestFactory(requestFactory);
    }

    @Bean
    @ConditionalOnMissingBean
    public java.time.Clock clock() {
        return java.time.Clock.systemDefaultZone();
    }

    @Override
    public void addInterceptors(@NonNull InterceptorRegistry registry) {
        if (rateLimitInterceptor != null) {
            registry.addInterceptor(rateLimitInterceptor)
                    .addPathPatterns("/api/**");
        }
    }

    /**
     * Registers resource handlers for frontend static assets with appropriate
     * Cache-Control headers.
     *
     * @param registry the resource handler registry
     */
    @Override
    public void addResourceHandlers(@NonNull ResourceHandlerRegistry registry) {
        CacheControl staticCache = staticMaxAgeSeconds <= 0
                ? CacheControl.noCache().mustRevalidate()
                : CacheControl.maxAge(staticMaxAgeSeconds, TimeUnit.SECONDS)
                        .cachePublic()
                        .mustRevalidate();

        // Unversioned JS/CSS bundles must revalidate with ETag so deployments take effect immediately
        CacheControl unversionedCodeCache = CacheControl.noCache().mustRevalidate();

        // Classpath static resources (default Spring Boot location)
        registry.addResourceHandler("/static/**")
                .addResourceLocations("classpath:/static/")
                .setCacheControl(staticCache);

        // Serve frontend HTML/CSS/JS from file system (dev) or classpath
        registry.addResourceHandler("/frontend/**")
                .addResourceLocations(
                        "file:frontend/",
                        "classpath:/frontend/"
                )
                .setCacheControl(unversionedCodeCache);

        // Direct root-relative assets (/css/**, /js/**, /assets/**, /images/**, /favicon.ico)
        registry.addResourceHandler("/css/**")
                .addResourceLocations("file:frontend/css/", "classpath:/frontend/css/")
                .setCacheControl(unversionedCodeCache);

        registry.addResourceHandler("/js/**")
                .addResourceLocations("file:frontend/js/", "classpath:/frontend/js/")
                .setCacheControl(unversionedCodeCache);

        registry.addResourceHandler("/assets/**")
                .addResourceLocations("file:frontend/assets/", "classpath:/frontend/assets/")
                .setCacheControl(staticCache);

        registry.addResourceHandler("/images/**")
                .addResourceLocations("file:frontend/images/", "classpath:/frontend/images/")
                .setCacheControl(staticCache);

        registry.addResourceHandler("/favicon.ico")
                .addResourceLocations("file:frontend/", "classpath:/frontend/", "classpath:/static/")
                .setCacheControl(staticCache);

        // Service Worker script handlers for root and frontend subpaths
        registry.addResourceHandler("/sw.js")
                .addResourceLocations("file:frontend/", "classpath:/frontend/", "classpath:/static/")
                .setCacheControl(CacheControl.noCache().mustRevalidate());

        registry.addResourceHandler("/frontend/sw.js")
                .addResourceLocations("file:frontend/", "classpath:/frontend/", "classpath:/static/")
                .setCacheControl(CacheControl.noCache().mustRevalidate());

        // Always revalidate HTML entrypoints & error templates so module references stay in sync
        CacheControl htmlCache = unversionedCodeCache;

        registry.addResourceHandler("/*.html")
                .addResourceLocations(
                        "file:frontend/",
                        "classpath:/frontend/"
                )
                .setCacheControl(htmlCache);

        registry.addResourceHandler("/error/**")
                .addResourceLocations(
                        "file:frontend/",
                        "classpath:/frontend/",
                        "classpath:/static/error/"
                )
                .setCacheControl(htmlCache);

        registry.addResourceHandler("/manifest.json")
                .addResourceLocations(
                        "file:frontend/",
                        "classpath:/static/",
                        "classpath:/frontend/"
                )
                .setCacheControl(htmlCache);

        registry.addResourceHandler("/frontend/manifest.json")
                .addResourceLocations(
                        "file:frontend/",
                        "classpath:/static/",
                        "classpath:/frontend/"
                )
                .setCacheControl(htmlCache);

        registry.addResourceHandler("/robots.txt")
                .addResourceLocations(
                        "file:frontend/",
                        "classpath:/static/"
                )
                .setCacheControl(htmlCache);

        registry.addResourceHandler("/sitemap.xml")
                .addResourceLocations(
                        "file:frontend/",
                        "classpath:/static/"
                )
                .setCacheControl(htmlCache);
    }
}
