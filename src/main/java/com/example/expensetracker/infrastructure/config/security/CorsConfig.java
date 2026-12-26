package com.example.expensetracker.infrastructure.config.security;

import java.net.URI;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

/**
 * Cross-Origin Resource Sharing (CORS) configuration.
 *
 * <p>Validates explicit origins via {@link URI}, enforces HTTPS-only origins
 * when the {@code prod} profile is active, falls back to the default deployment
 * web origin only when no explicit origins are configured, and exposes
 * rate-limit backoff headers to cross-origin clients.</p>
 */
@Slf4j
@Configuration
public class CorsConfig {

    static final String DEFAULT_PRODUCTION_WEB_ORIGIN = "https://cozy-narwhal-3099ad.netlify.app";

    // 10.0.2.2 is the Android Emulator host loopback alias in this dev-only origin list.
    @SuppressWarnings("java:S1313")
    private static final List<String> DEV_ALLOWED_ORIGINS = List.of(
            "http://localhost:8080",
            "http://localhost:8081",
            "http://localhost:19006",
            "http://localhost:3000",
            "http://localhost:5173",
            "http://localhost:5500",
            "http://localhost:63342",
            "http://127.0.0.1:8080",
            "http://127.0.0.1:8081",
            "http://127.0.0.1:5500",
            "http://127.0.0.1:63342",
            "http://10.0.2.2:8080"
    );

    private static final List<String> ALLOWED_METHODS = List.of(
            "GET", "POST", "PUT", "DELETE", "OPTIONS", "PATCH"
    );

    private static final List<String> ALLOWED_HEADERS = List.of(
            "Authorization", "Cache-Control", "Content-Type", "Accept",
            "X-Requested-With", "Origin", "X-Currency", "X-Browser-Session", "X-XSRF-TOKEN"
    );

    private static final List<String> EXPOSED_HEADERS = List.of(
            "Authorization", "Content-Type", "Content-Disposition", "Content-Length",
            "Retry-After", "X-RateLimit-Limit", "X-RateLimit-Remaining"
    );

    private final CorsProperties corsProperties;
    private final Environment environment;

    @Autowired
    public CorsConfig(
            ObjectProvider<CorsProperties> corsPropertiesProvider,
            ObjectProvider<Environment> environmentProvider) {
        this(
                corsPropertiesProvider != null ? corsPropertiesProvider.getIfAvailable() : null,
                environmentProvider != null ? environmentProvider.getIfAvailable() : null);
    }

    public CorsConfig(CorsProperties corsProperties, Environment environment) {
        this.corsProperties = corsProperties != null ? corsProperties : new CorsProperties(List.of());
        this.environment = environment;
    }

    public CorsConfig(CorsProperties corsProperties) {
        this(corsProperties, (Environment) null);
    }

    /** Executes {@code corsConfigurationSource} (cors configuration source). */
    @Bean
    public CorsConfigurationSource corsConfigurationSource() {
        CorsConfiguration config = new CorsConfiguration();
        config.setAllowedOrigins(getCleanOrigins());
        config.setAllowedMethods(ALLOWED_METHODS);
        config.setAllowedHeaders(ALLOWED_HEADERS);
        config.setExposedHeaders(EXPOSED_HEADERS);
        config.setAllowCredentials(true);
        config.setMaxAge(3600L);

        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/**", config);
        return source;
    }

    private List<String> getCleanOrigins() {
        boolean prod = isProductionProfile();
        Set<String> configured = new LinkedHashSet<>();

        for (String entry : corsProperties.allowedOrigins()) {
            if (entry == null) {
                continue;
            }
            for (String token : entry.split(",")) {
                String trimmed = token.trim();
                if (trimmed.isEmpty()) {
                    continue;
                }
                String normalized = normalizeOrigin(trimmed, prod);
                if (normalized != null) {
                    configured.add(normalized);
                } else {
                    log.warn("Ignoring invalid or disallowed CORS origin (prod={}): {}",
                            prod, sanitizeForLog(trimmed));
                }
            }
        }

        Set<String> origins = new LinkedHashSet<>();
        if (configured.isEmpty()) {
            origins.add(DEFAULT_PRODUCTION_WEB_ORIGIN);
        } else {
            origins.addAll(configured);
        }
        if (!prod) {
            origins.addAll(DEV_ALLOWED_ORIGINS);
        }
        return new ArrayList<>(origins);
    }

    private boolean isProductionProfile() {
        return environment != null && environment.acceptsProfiles(Profiles.of("prod"));
    }

    static String normalizeOrigin(String value, boolean prod) {
        if (value == null || value.isBlank() || "null".equalsIgnoreCase(value)
                || value.contains("*") || containsControlOrWhitespace(value)) {
            return null;
        }
        final URI uri;
        try {
            uri = URI.create(value);
        } catch (IllegalArgumentException ex) {
            return null;
        }

        String scheme = uri.getScheme();
        if (scheme == null) {
            return null;
        }
        String normalizedScheme = scheme.toLowerCase(Locale.ROOT);
        boolean schemeAllowed = "https".equals(normalizedScheme) || (!prod && "http".equals(normalizedScheme));
        if (!schemeAllowed) {
            return null;
        }

        String host = uri.getHost();
        if (host == null || host.isBlank()
                || uri.getUserInfo() != null
                || (uri.getRawPath() != null && !uri.getRawPath().isEmpty())
                || uri.getRawQuery() != null
                || uri.getRawFragment() != null) {
            return null;
        }

        int port = uri.getPort();
        if (port < -1 || port == 0 || port > 65535) {
            return null;
        }

        String normalizedHost = host.toLowerCase(Locale.ROOT);
        return port > 0
                ? normalizedScheme + "://" + normalizedHost + ":" + port
                : normalizedScheme + "://" + normalizedHost;
    }

    private static boolean containsControlOrWhitespace(String value) {
        for (int i = 0; i < value.length(); i++) {
            char ch = value.charAt(i);
            if (ch <= 0x20 || ch == 0x7F) {
                return true;
            }
        }
        return false;
    }

    private static String sanitizeForLog(String value) {
        StringBuilder sb = new StringBuilder(Math.min(value.length(), 120));
        for (int i = 0; i < value.length() && sb.length() < 120; i++) {
            char ch = value.charAt(i);
            sb.append(ch >= 0x20 && ch != 0x7F ? ch : '?');
        }
        return sb.toString();
    }
}
