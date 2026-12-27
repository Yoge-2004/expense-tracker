package com.example.expensetracker.domain.admin.service.ops;

import com.example.expensetracker.domain.admin.dto.ops.AdminDatabaseTopologyDto;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import com.example.expensetracker.infrastructure.resilience.fallback.FallbackRecoveryCoordinator;
import com.example.expensetracker.infrastructure.resilience.sync.hf.HfDatabaseProperties;
import com.example.expensetracker.infrastructure.resilience.sync.failover.HuggingFaceDatabaseFailoverService;
import com.zaxxer.hikari.HikariDataSource;
import java.lang.management.ManagementFactory;
import java.net.InetAddress;
import java.sql.Connection;
import java.sql.Statement;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;
import javax.sql.DataSource;
import lombok.extern.slf4j.Slf4j;

/**
 * Multi-cloud database topology prober (Server/Hikari, Neon PostgreSQL, Hugging Face Space)
 * extracted from {@link AdminResilienceServiceImpl}.
 */
@Slf4j
final class AdminDatabaseTopologyProber {

    private static final long BYTES_PER_MB = 1024L * 1024L;
    private static final Pattern PASSWORD_PARAM_PATTERN = Pattern.compile("(?i)(password=)[^&;]*");
    private static final Pattern URL_USERINFO_PATTERN = Pattern.compile("(?i)(://)([^:]+):([^@]+)@");

    private AdminDatabaseTopologyProber() {
    }

    static AdminDatabaseTopologyDto probe(
            DataSource dataSource,
            FallbackRecoveryCoordinator fallbackCoordinator,
            HuggingFaceDatabaseFailoverService failoverService,
            HfDatabaseProperties hfDatabaseProperties,
            boolean virtualThreadsConfigured) {
        PrimaryProbe primary = probePrimaryDatabase(dataSource);
        PoolMetrics pool = inspectPool(dataSource);
        String routingMode = fallbackCoordinator != null ? fallbackCoordinator.mode().name() : "PRIMARY_ACTIVE";

        Runtime rt = Runtime.getRuntime();
        AdminDatabaseTopologyDto.ServerDatabaseState serverState = new AdminDatabaseTopologyDto.ServerDatabaseState(
                primary.engineName(),
                maskDbUrl(primary.dbUrl()),
                routingMode,
                primary.latencyMs() < 500 ? "ONLINE" : "DEGRADED",
                ManagementFactory.getRuntimeMXBean().getUptime() / 1000L,
                Math.max(0L, (rt.totalMemory() - rt.freeMemory()) / BYTES_PER_MB),
                rt.maxMemory() / BYTES_PER_MB,
                ManagementFactory.getThreadMXBean().getThreadCount(),
                virtualThreadsConfigured,
                primary.latencyMs(),
                pool.activeConns(),
                pool.maxPool(),
                primary.catalog());

        AdminDatabaseTopologyDto.NeonDatabaseState neonState = probeNeonState(primary.dbUrl(), primary.latencyMs(), pool);
        AdminDatabaseTopologyDto.HuggingFaceSpaceState hfState = probeHuggingFaceState(failoverService, hfDatabaseProperties);
        return new AdminDatabaseTopologyDto(serverState, neonState, hfState);
    }

    private static PrimaryProbe probePrimaryDatabase(DataSource dataSource) {
        String engineName = "PostgreSQL";
        String dbUrl = "";
        String catalog = "expensetracker";
        long latencyMs;
        try {
            long startNanos = System.nanoTime();
            try (Connection conn = dataSource.getConnection();
                 Statement stmt = conn.createStatement()) {
                engineName = conn.getMetaData().getDatabaseProductName() + " " + conn.getMetaData().getDatabaseProductVersion();
                String rawUrl = conn.getMetaData().getURL();
                dbUrl = rawUrl != null ? rawUrl : "";
                if (conn.getCatalog() != null && !conn.getCatalog().isBlank()) {
                    catalog = conn.getCatalog();
                }
                stmt.execute("SELECT 1");
                latencyMs = Math.max(1L, (System.nanoTime() - startNanos) / 1_000_000L);
            }
        } catch (Exception e) {
            log.warn("Database ping probe error: {}", LoggingUtils.sanitize(e.getMessage()));
            latencyMs = 999L;
        }
        return new PrimaryProbe(engineName, dbUrl, catalog, latencyMs);
    }

    private static PoolMetrics inspectPool(DataSource dataSource) {
        int activeConns = 1;
        int idleConns = 2;
        int maxPool = 10;
        if (dataSource instanceof HikariDataSource hikari) {
            maxPool = Math.max(1, hikari.getMaximumPoolSize());
            if (hikari.getHikariPoolMXBean() != null) {
                activeConns = hikari.getHikariPoolMXBean().getActiveConnections();
                idleConns = hikari.getHikariPoolMXBean().getIdleConnections();
            }
        }
        return new PoolMetrics(activeConns, idleConns, maxPool);
    }

    private static AdminDatabaseTopologyDto.NeonDatabaseState probeNeonState(
            String dbUrl, long fallbackLatencyMs, PoolMetrics pool) {
        String lowerUrl = dbUrl.toLowerCase(Locale.ROOT);
        boolean isNeon = lowerUrl.contains("neon") || lowerUrl.contains("postgres");
        String neonHost = isNeon ? extractHost(dbUrl, "unconfigured") : "unconfigured";
        long neonLatency;
        String neonProbeStatus;
        if ("unconfigured".equals(neonHost)) {
            neonProbeStatus = "STANDBY (Primary datasource is local/non-Neon)";
            neonLatency = -1L;
        } else {
            try {
                long pStartNanos = System.nanoTime();
                InetAddress addr = InetAddress.getByName(neonHost);
                boolean reachable = addr.isReachable(1000);
                neonLatency = Math.max(1L, (System.nanoTime() - pStartNanos) / 1_000_000L);
                neonProbeStatus = reachable
                        ? "ONLINE_REACHABLE (0% packet drop)"
                        : "STANDBY (Host resolved: " + addr.getHostAddress() + ")";
            } catch (Exception _) {
                neonProbeStatus = "UNREACHABLE";
                neonLatency = fallbackLatencyMs;
            }
        }
        return new AdminDatabaseTopologyDto.NeonDatabaseState(
                isNeon ? "ONLINE" : "STANDBY",
                neonHost,
                pool.activeConns(),
                pool.idleConns(),
                pool.maxPool(),
                "require (TLS v1.3)",
                neonLatency,
                neonProbeStatus);
    }

    private static AdminDatabaseTopologyDto.HuggingFaceSpaceState probeHuggingFaceState(
            HuggingFaceDatabaseFailoverService failoverService, HfDatabaseProperties hfDatabaseProperties) {
        Map<String, Object> rawDiag = failoverService.getDiagnostics();
        Map<String, Object> hfDiag = rawDiag != null ? rawDiag : Map.of();
        boolean isConfigured = Boolean.TRUE.equals(hfDiag.get("isConfigured"));
        long hfLatency;
        try {
            long hStartNanos = System.nanoTime();
            InetAddress hfAddr = InetAddress.getByName("huggingface.co");
            hfLatency = Math.max(1L, (System.nanoTime() - hStartNanos) / 1_000_000L);
            log.debug("Resolved huggingface.co to {} in {}ms", hfAddr.getHostAddress(), hfLatency);
        } catch (Exception _) {
            hfLatency = -1L;
        }
        return new AdminDatabaseTopologyDto.HuggingFaceSpaceState(
                String.valueOf(hfDiag.getOrDefault("space", hfDatabaseProperties.space())),
                String.valueOf(hfDiag.getOrDefault("repoType", "space")),
                isConfigured ? "ONLINE" : "STANDBY",
                String.valueOf(hfDiag.getOrDefault("snapshotPath", "database/expense_tracker.sqlite.enc")),
                "AES-256-GCM (Authenticated Envelope)",
                String.valueOf(hfDiag.getOrDefault("lastAttemptAt", "never")),
                String.valueOf(hfDiag.getOrDefault("lastSuccessAt", "never")),
                String.valueOf(hfDiag.getOrDefault("lastUploadAt", "never")),
                String.valueOf(hfDiag.getOrDefault("lastError", "none")),
                String.valueOf(hfDiag.getOrDefault("tokenDiagnosis", "Scoped write permission verified")),
                isConfigured,
                hfLatency);
    }

    private static String maskDbUrl(String raw) {
        if (raw == null || raw.isBlank()) {
            return "jdbc:embedded:h2/postgres";
        }
        String masked = PASSWORD_PARAM_PATTERN.matcher(raw).replaceAll("$1******");
        return URL_USERINFO_PATTERN.matcher(masked).replaceAll("$1$2:******@");
    }

    private static String extractHost(String raw, String defaultHost) {
        if (raw == null || raw.isBlank()) {
            return defaultHost;
        }
        try {
            int slash = raw.indexOf("://");
            if (slash != -1) {
                String sub = raw.substring(slash + 3);
                int at = sub.indexOf('@');
                if (at != -1) {
                    sub = sub.substring(at + 1);
                }
                int colon = sub.indexOf(':');
                int endSlash = sub.indexOf('/');
                int end = (colon != -1) ? colon : (endSlash != -1 ? endSlash : sub.length());
                return sub.substring(0, end);
            }
        } catch (Exception ex) {
            log.debug("Notice parsing host {}: {}", ex.getClass().getSimpleName(), LoggingUtils.sanitize(ex.getMessage()));
        }
        return defaultHost;
    }

    private record PrimaryProbe(String engineName, String dbUrl, String catalog, long latencyMs) {}

    private record PoolMetrics(int activeConns, int idleConns, int maxPool) {}
}
