package com.example.expensetracker.infrastructure.resilience.fallback;

import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import lombok.extern.slf4j.Slf4j;

import javax.sql.DataSource;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Proxy;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.regex.Pattern;

/**
 * Connection lease proxy, secret-redacting error sanitizer, and quiet resource shutdown
 * utilities supporting {@link ResilientRoutingDataSource}.
 */
@Slf4j
final class ResilientRoutingSupport {

    private static final int MAX_ERROR_LENGTH = 256;
    private static final Pattern URL_CREDENTIAL_PATTERN =
            Pattern.compile("(?i)(://[^/\\s:@]+:)([^@\\s]+)(@)");
    private static final Pattern KV_SECRET_PATTERN =
            Pattern.compile("(?i)(password|passwd|pwd|secret|token|api_key|apikey|access_token|auth)\\s*=\\s*([^\\s;,&'\"]+)");
    private static final Pattern BEARER_TOKEN_PATTERN =
            Pattern.compile("(?i)Bearer\\s+[A-Za-z0-9._~+/=-]+");

    private ResilientRoutingSupport() {
    }

    static Connection trackFallbackLease(Connection connection, Runnable onRelease) {
        AtomicBoolean leaseClosed = new AtomicBoolean();
        return (Connection) Proxy.newProxyInstance(
                Connection.class.getClassLoader(),
                new Class<?>[]{Connection.class},
                (proxy, method, args) -> {
                    String name = method.getName();
                    if (method.getDeclaringClass() == Object.class) {
                        return switch (name) {
                            case "equals" -> proxy == args[0];
                            case "hashCode" -> System.identityHashCode(proxy);
                            case "toString" -> "FallbackLeaseProxy[" + connection + "]";
                            default -> method.invoke(connection, args);
                        };
                    }
                    if ("close".equals(name) && method.getParameterCount() == 0) {
                        if (leaseClosed.compareAndSet(false, true)) {
                            try {
                                return method.invoke(connection, args);
                            } catch (InvocationTargetException e) {
                                throw e.getCause();
                            } finally {
                                onRelease.run();
                            }
                        }
                        return null;
                    }
                    try {
                        return method.invoke(connection, args);
                    } catch (InvocationTargetException e) {
                        throw e.getCause();
                    }
                });
    }

    static String sanitizeError(String raw) {
        if (raw == null || raw.isBlank()) {
            return "unknown error";
        }
        String clean = LoggingUtils.sanitize(raw);
        clean = URL_CREDENTIAL_PATTERN.matcher(clean).replaceAll("$1[REDACTED]$3");
        clean = KV_SECRET_PATTERN.matcher(clean).replaceAll("$1=[REDACTED]");
        clean = BEARER_TOKEN_PATTERN.matcher(clean).replaceAll("Bearer [REDACTED]");
        return clean.length() > MAX_ERROR_LENGTH
                ? clean.substring(0, MAX_ERROR_LENGTH) + "..."
                : clean;
    }

    static void closeQuietly(Connection connection) {
        if (connection != null) {
            try {
                connection.close();
            } catch (SQLException _) {
                // nothing useful to do with a connection that will not close
            }
        }
    }

    static void closePool(DataSource ds) {
        if (ds instanceof AutoCloseable closeable) {
            try {
                closeable.close();
            } catch (Exception e) {
                log.debug("Could not close a database pool cleanly: {}", sanitizeError(e.getMessage()));
            }
        }
    }
}
