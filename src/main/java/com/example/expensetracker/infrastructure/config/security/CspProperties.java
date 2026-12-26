package com.example.expensetracker.infrastructure.config.security;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.util.List;

/**
 * Externalized Content-Security-Policy configuration allowing deployment-specific
 * origins without editing {@link SecurityConfig}.
 */
@ConfigurationProperties(prefix = "app.security.csp")
public record CspProperties(
        List<String> scriptSrc,
        List<String> styleSrc,
        List<String> fontSrc,
        List<String> imgSrc,
        List<String> mediaSrc,
        List<String> connectSrc,
        List<String> frameSrc
) {

    /**
     * Returns the default CSP configuration supporting Google Sign-In, Google Fonts,
     * blob-backed PDF report previews, and local IndexedDB image/video wallpapers.
     *
     * @return default {@link CspProperties} instance
     */
    public static CspProperties defaults() {
        return new CspProperties(
                List.of("'self'", "'unsafe-inline'", "https://cdn.jsdelivr.net", "https://accounts.google.com"),
                List.of("'self'", "'unsafe-inline'", "https://fonts.googleapis.com", "https://accounts.google.com"),
                List.of("'self'", "data:", "https://fonts.gstatic.com"),
                List.of("'self'", "data:", "blob:", "https://images.unsplash.com",
                        "https://*.googleusercontent.com", "https://cozy-narwhal-3099ad.netlify.app"),
                List.of("'self'", "blob:"),
                List.of("'self'", "https://accounts.google.com", "https://ipapi.co",
                        "https://yoge-2004-expense-tracker-backend.hf.space"),
                List.of("'self'", "blob:", "https://accounts.google.com")
        );
    }

    /**
     * Compiles the configured directive lists into a standard CSP header value.
     *
     * @return formatted Content-Security-Policy header string
     */
    public String buildPolicyHeader() {
        CspProperties fallback = defaults();
        return "default-src 'self'; "
                + "script-src " + joinOrDefault(scriptSrc, fallback.scriptSrc()) + "; "
                + "style-src " + joinOrDefault(styleSrc, fallback.styleSrc()) + "; "
                + "font-src " + joinOrDefault(fontSrc, fallback.fontSrc()) + "; "
                + "img-src " + joinOrDefault(imgSrc, fallback.imgSrc()) + "; "
                + "media-src " + joinOrDefault(mediaSrc, fallback.mediaSrc()) + "; "
                + "connect-src " + joinOrDefault(connectSrc, fallback.connectSrc()) + "; "
                + "frame-src " + joinOrDefault(frameSrc, fallback.frameSrc()) + "; "
                + "frame-ancestors 'self'; "
                + "form-action 'self'; "
                + "object-src 'none'; "
                + "base-uri 'self';";
    }

    private static String joinOrDefault(List<String> configured, List<String> fallback) {
        List<String> effective = (configured == null || configured.isEmpty()) ? fallback : configured;
        return String.join(" ", effective);
    }
}
