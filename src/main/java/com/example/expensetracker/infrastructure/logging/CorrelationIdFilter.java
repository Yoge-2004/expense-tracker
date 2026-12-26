package com.example.expensetracker.infrastructure.logging;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.jspecify.annotations.NonNull;
import lombok.extern.slf4j.Slf4j;
import org.slf4j.MDC;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;
import java.io.IOException;
import java.util.UUID;



/**
 * Production-ready HTTP request filter that establishes a unique correlation / trace ID
 * and populates the SLF4J Mapped Diagnostic Context (MDC) for every request.
 *
 * <p>Key capabilities:
 * <ul>
 *   <li>Generates or propagates {@code X-Request-Id} / {@code X-Correlation-Id} across threads.</li>
 *   <li>Appends {@code X-Request-Id} header to HTTP responses for client-side tracing.</li>
 *   <li>Populates MDC keys: {@code traceId}, {@code clientIp}, {@code method}, {@code uri}.</li>
 *   <li>Monitors request duration and logs structured completion summaries.</li>
 *   <li>Detects and alerts on slow requests exceeding 1,000ms.</li>
 *   <li>Guarantees {@code MDC.clear()} execution to prevent context leakage across virtual/worker threads.</li>
 * </ul>
 * </p>
 */
@Slf4j
@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
public class CorrelationIdFilter extends OncePerRequestFilter {

    public static final String TRACE_ID_MDC_KEY = "traceId";
    public static final String CLIENT_IP_MDC_KEY = "clientIp";
    public static final String METHOD_MDC_KEY = "method";
    public static final String URI_MDC_KEY = "uri";
    public static final String USER_MDC_KEY = "userEmail";

    public static final String REQUEST_ID_HEADER = "X-Request-Id";
    public static final String CORRELATION_ID_HEADER = "X-Correlation-Id";

    private static final long SLOW_REQUEST_THRESHOLD_MS = 1000L;

    private final com.example.expensetracker.infrastructure.security.ip.ClientIpResolver clientIpResolver;

    public CorrelationIdFilter() {
        this(null);
    }

    /**
     * Creates a filter using {@code clientIpResolver} when available, falling back to the socket address otherwise.
     * X-Forwarded-For is never read directly here to prevent request-log IP spoofing.
     */
    @Autowired
    public CorrelationIdFilter(
            @Autowired(required = false) com.example.expensetracker.infrastructure.security.ip.ClientIpResolver clientIpResolver) {
        this.clientIpResolver = clientIpResolver;
    }

    @Override
    protected void doFilterInternal(@NonNull HttpServletRequest request,
                                    @NonNull HttpServletResponse response,
                                    @NonNull FilterChain filterChain)
            throws ServletException, IOException {

        String traceId = resolveTraceId(request);
        String clientIp = resolveClientIp(request);
        String method = request.getMethod();
        String uri = request.getRequestURI();

        MDC.put(TRACE_ID_MDC_KEY, traceId);
        MDC.put(CLIENT_IP_MDC_KEY, clientIp);
        MDC.put(METHOD_MDC_KEY, method);
        MDC.put(URI_MDC_KEY, uri);

        response.setHeader(REQUEST_ID_HEADER, traceId);

        long startNanos = System.nanoTime();
        boolean isApiRequest = uri.startsWith("/api");

        if (isApiRequest && log.isDebugEnabled()) {
            String queryString = request.getQueryString();
            log.debug("Incoming HTTP {} {} (clientIp={}, params={})",
                    method, uri, clientIp, queryString != null ? queryString : "none");
        }

        try {
            filterChain.doFilter(request, response);
        } finally {
            long durationMs = (System.nanoTime() - startNanos) / 1_000_000;
            int status = response.getStatus();

            if (durationMs > SLOW_REQUEST_THRESHOLD_MS) {
                log.warn("Slow HTTP request detected: {} {} completed with status {} in {}ms",
                        method, uri, status, durationMs);
            } else if (isApiRequest) {
                if (status >= 500) {
                    log.error("HTTP {} {} failed with status {} in {}ms", method, uri, status, durationMs);
                } else if (status >= 400) {
                    log.warn("HTTP {} {} completed with status {} in {}ms", method, uri, status, durationMs);
                } else {
                    log.info("HTTP {} {} completed with status {} in {}ms", method, uri, status, durationMs);
                }
            }

            MDC.clear();
        }
    }

    private static final int MAX_TRACE_ID_LENGTH = 64;

    private String resolveTraceId(HttpServletRequest request) {
        String reqId = sanitizeTraceId(request.getHeader(REQUEST_ID_HEADER));
        if (!reqId.isEmpty()) {
            return reqId;
        }
        String corrId = sanitizeTraceId(request.getHeader(CORRELATION_ID_HEADER));
        if (!corrId.isEmpty()) {
            return corrId;
        }
        return UUID.randomUUID().toString();
    }

    private String sanitizeTraceId(String raw) {
        if (raw == null || raw.isBlank()) {
            return "";
        }
        int len = raw.length();
        StringBuilder sb = new StringBuilder(Math.min(len, MAX_TRACE_ID_LENGTH));
        for (int i = 0; i < len && sb.length() < MAX_TRACE_ID_LENGTH; i++) {
            char c = raw.charAt(i);
            if ((c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9')
                    || c == '.' || c == '_' || c == ':' || c == '-') {
                sb.append(c);
            }
        }
        return sb.toString();
    }

    private String resolveClientIp(HttpServletRequest request) {
        String ip = clientIpResolver != null ? clientIpResolver.resolve(request) : request.getRemoteAddr();
        return ip != null ? sanitize(ip) : "unknown";
    }

    private String sanitize(String input) {
        if (input == null || input.isEmpty()) {
            return "";
        }
        int len = input.length();
        StringBuilder sb = null;
        for (int i = 0; i < len; i++) {
            char c = input.charAt(i);
            if (c == '\r' || c == '\n' || c == '\t') {
                if (sb == null) {
                    sb = new StringBuilder(len);
                    sb.append(input, 0, i);
                }
            } else if (sb != null) {
                sb.append(c);
            }
        }
        return (sb != null ? sb.toString() : input).trim();
    }
}
