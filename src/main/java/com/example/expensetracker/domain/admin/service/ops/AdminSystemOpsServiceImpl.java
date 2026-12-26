package com.example.expensetracker.domain.admin.service.ops;

import java.io.File;
import java.nio.file.Files;
import java.nio.file.Path;
import java.lang.management.ManagementFactory;
import java.lang.management.OperatingSystemMXBean;
import java.sql.Connection;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.regex.Pattern;
import javax.sql.DataSource;

import com.zaxxer.hikari.HikariDataSource;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;

import com.example.expensetracker.domain.admin.dto.ops.AdminLogEntryDto;
import com.example.expensetracker.domain.admin.dto.ops.AdminTelemetryDto;
import com.example.expensetracker.domain.admin.model.AdminAuditLog;
import com.example.expensetracker.domain.admin.repository.AdminAuditLogRepository;
import com.example.expensetracker.domain.admin.service.audit.AdminAuditService;
import com.example.expensetracker.domain.admin.service.audit.AdminMetricsService;
import com.example.expensetracker.domain.ai.service.MlInferenceClient;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import com.example.expensetracker.infrastructure.logging.MemoryLogAppender;

/**
 * Implementation of {@link AdminSystemOpsService}.
 *
 * @author Yogeshwaran
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class AdminSystemOpsServiceImpl implements AdminSystemOpsService {

    private static final long BYTES_PER_MB = 1024L * 1024L;
    private static final long BYTES_PER_GB = 1024L * 1024L * 1024L;
    private static final Pattern JDBC_USERINFO_PATTERN = Pattern.compile("(://)[^/@]*@");

    private final DataSource dataSource;
    private final AdminAuditLogRepository auditLogRepository;
    private final AdminAuditService auditService;
    private final AdminMetricsService metricsService;
    private final MemoryLogAppender memoryLogAppender;
    private final MlInferenceClient mlInferenceClient;

    @Value("${spring.threads.virtual.enabled:false}")
    private boolean virtualThreadsConfigured;

    @Override
    public AdminTelemetryDto getTelemetry() {
        Runtime rt = Runtime.getRuntime();
        long totalMb = rt.totalMemory() / BYTES_PER_MB;
        long freeMb = rt.freeMemory() / BYTES_PER_MB;
        long maxMb = rt.maxMemory() / BYTES_PER_MB;
        if (maxMb <= 0 || maxMb > 100000) {
            maxMb = Math.max(totalMb, 512L);
        }
        long usedMb = Math.max(1L, totalMb - freeMb);

        long uptimeSec = Math.max(1L, ManagementFactory.getRuntimeMXBean().getUptime() / 1000L);
        int activeThreads = ManagementFactory.getThreadMXBean().getThreadCount();
        int peakThreads = ManagementFactory.getThreadMXBean().getPeakThreadCount();
        String jvmVer = System.getProperty("java.version");
        String osName = System.getProperty("os.name") + " " + System.getProperty("os.arch");

        double processCpu = 0.0;
        double systemCpu = 0.0;
        long totalPhysRam = 0;
        long freePhysRam = 0;
        try {
            OperatingSystemMXBean baseOs = ManagementFactory.getOperatingSystemMXBean();
            if (baseOs instanceof com.sun.management.OperatingSystemMXBean sunOs) {
                double pLoad = sunOs.getProcessCpuLoad();
                if (pLoad >= 0) processCpu = Math.round(pLoad * 1000.0) / 10.0;
                double sLoad = sunOs.getCpuLoad();
                if (sLoad >= 0) systemCpu = Math.round(sLoad * 1000.0) / 10.0;
                totalPhysRam = sunOs.getTotalMemorySize() / BYTES_PER_MB;
                freePhysRam = sunOs.getFreeMemorySize() / BYTES_PER_MB;
            }
        } catch (Exception ex) {
            log.debug("Notice reading OS physical memory: {}", LoggingUtils.sanitize(ex.getMessage()));
        }

        long[] cgroupMemMb = readCgroupMemoryMb();
        if (cgroupMemMb != null) {
            totalPhysRam = cgroupMemMb[1];
            freePhysRam = Math.max(0L, cgroupMemMb[1] - cgroupMemMb[0]);
        }
        if (totalPhysRam <= 0) totalPhysRam = maxMb * 2L;
        long usedPhysRam = cgroupMemMb != null
                ? Math.max(usedMb, cgroupMemMb[0])
                : Math.max(usedMb, totalPhysRam - freePhysRam);

        long diskTotalGb = 0;
        long diskFreeGb = 0;
        try {
            File root = new File(".");
            diskTotalGb = root.getTotalSpace() / BYTES_PER_GB;
            diskFreeGb = root.getUsableSpace() / BYTES_PER_GB;
        } catch (Exception ex) {
            log.debug("Notice probing disk space: {}", LoggingUtils.sanitize(ex.getMessage()));
        }
        long diskUsedGb = Math.max(0L, diskTotalGb - diskFreeGb);

        long nonHeapMb = 0;
        try {
            nonHeapMb = Math.max(0L, ManagementFactory.getMemoryMXBean().getNonHeapMemoryUsage().getUsed() / BYTES_PER_MB);
        } catch (Exception ex) {
            log.debug("Notice reading non-heap memory: {}", LoggingUtils.sanitize(ex.getMessage()));
        }

        String dbProduct = "PostgreSQL";
        String dbUrl = "";
        try (Connection conn = dataSource.getConnection()) {
            dbProduct = conn.getMetaData().getDatabaseProductName();
            dbUrl = maskJdbcUrl(conn.getMetaData().getURL());
        } catch (Exception ex) {
            log.debug("Notice checking database metadata: {}", LoggingUtils.sanitize(ex.getMessage()));
        }

        int activeConns = 1;
        int idleConns = 1;
        int totalConns = 2;
        int maxPoolSize = 10;
        if (dataSource instanceof HikariDataSource hikari) {
            maxPoolSize = hikari.getMaximumPoolSize();
            if (hikari.getHikariPoolMXBean() != null) {
                activeConns = hikari.getHikariPoolMXBean().getActiveConnections();
                idleConns = hikari.getHikariPoolMXBean().getIdleConnections();
                totalConns = hikari.getHikariPoolMXBean().getTotalConnections();
            } else {
                totalConns = Math.max(1, hikari.getHikariConfigMXBean() != null
                        ? hikari.getHikariConfigMXBean().getMaximumPoolSize() : 10);
                idleConns = Math.max(0, totalConns - activeConns);
            }
        }

        return new AdminTelemetryDto(
                jvmVer,
                uptimeSec,
                usedMb,
                maxMb,
                rt.availableProcessors(),
                activeThreads,
                virtualThreadsConfigured,
                dbProduct,
                dbUrl,
                activeConns,
                idleConns,
                totalConns,
                100,
                processCpu,
                systemCpu,
                usedPhysRam,
                totalPhysRam,
                diskUsedGb,
                diskTotalGb,
                diskFreeGb,
                peakThreads,
                nonHeapMb,
                maxPoolSize,
                osName
        );
    }

    @Override
    public List<AdminLogEntryDto> getApplicationLogs(int lines, String level, String query) {
        int max = Math.clamp(lines, 10, 1000);
        var recentSpring = memoryLogAppender.getRecentLogs(max, level, query);
        List<AdminLogEntryDto> springLogs = recentSpring == null ? List.of()
                : recentSpring.stream()
                        .filter(Objects::nonNull)
                        .map(entry -> new AdminLogEntryDto(
                                entry.timestamp(), entry.level(), entry.thread(), entry.logger(), entry.message()))
                        .toList();

        List<AdminLogEntryDto> mlLogs = fetchMlLogsSafely(max, level, query);
        if (mlLogs.isEmpty()) {
            return springLogs;
        }

        List<AdminLogEntryDto> combined = new ArrayList<>(springLogs.size() + mlLogs.size());
        combined.addAll(springLogs);
        combined.addAll(mlLogs);

        combined.sort((a, b) -> {
            String tsA = a.timestamp() != null ? a.timestamp() : "";
            String tsB = b.timestamp() != null ? b.timestamp() : "";
            return tsA.compareTo(tsB);
        });

        if (combined.size() > max) {
            return new ArrayList<>(combined.subList(combined.size() - max, combined.size()));
        }
        return combined;
    }

    private List<AdminLogEntryDto> fetchMlLogsSafely(int max, String level, String query) {
        try {
            var entries = mlInferenceClient.getLogs(max, level, query);
            if (entries == null || entries.isEmpty()) {
                return List.of();
            }
            return entries.stream()
                    .filter(Objects::nonNull)
                    .map(entry -> new AdminLogEntryDto(
                            entry.timestamp(), entry.level(), entry.thread(), entry.logger(), entry.message()))
                    .toList();
        } catch (Exception ex) {
            log.debug("ML log fetch unavailable; returning Spring logs only: {}", LoggingUtils.sanitize(ex.getMessage()));
            return List.of();
        }
    }

    @Override
    public void purgeCaches(User actor, String ipAddress, String userAgent) {
        Objects.requireNonNull(actor, "actor must not be null");
        metricsService.refreshMetrics();

        auditService.recordAction(
                actor.getId(),
                actor.getUsername() != null ? actor.getUsername() : actor.getEmail(),
                "PURGE_RUNTIME_CACHE",
                "SYSTEM_CACHE",
                "PLATFORM_METRICS",
                "In-memory metrics cache cleared and rebuilt.",
                ipAddress,
                userAgent
        );
        log.info("Runtime cache purged by admin={}", LoggingUtils.maskEmail(actor.getEmail()));
    }

    @Override
    public String exportAuditLogsCsv() {
        List<AdminAuditLog> logs = auditLogRepository.findAll(
                PageRequest.of(0, 5000, Sort.by("createdAt").descending())).getContent();

        StringBuilder csv = new StringBuilder(Math.max(256, logs.size() * 128));
        csv.append("ID,Timestamp,ActorUsername,Action,TargetResource,TargetID,IPAddress,Details\n");

        for (AdminAuditLog l : logs) {
            if (l == null) {
                continue;
            }
            csv.append(l.getId() != null ? l.getId() : "").append(",")
               .append(l.getCreatedAt() != null ? l.getCreatedAt() : "").append(",")
               .append(escapeCsv(l.getActorUsername())).append(",")
               .append(escapeCsv(l.getAction())).append(",")
               .append(escapeCsv(l.getTargetResource())).append(",")
               .append(escapeCsv(l.getTargetId())).append(",")
               .append(escapeCsv(l.getIpAddress())).append(",")
               .append(escapeCsv(l.getDetails())).append("\n");
        }

        return csv.toString();
    }

    /**
     * Quotes a CSV cell and neutralises spreadsheet formula injection: a value that starts with
     * {@code = + - @} or a tab is prefixed with an apostrophe so Excel/Sheets read it as text.
     */
    public static String escapeCsv(String val) {
        if (val == null) return "\"\"";
        String cleaned = val.replace("\r", " ").replace("\n", " ");
        if (!cleaned.isEmpty()) {
            char first = cleaned.charAt(0);
            if (first == '=' || first == '+' || first == '-' || first == '@' || first == '\t') {
                cleaned = "'" + cleaned;
            }
        }
        return "\"" + cleaned.replace("\"", "\"\"") + "\"";
    }

    /** Keeps only the driver, host and database of a JDBC URL; credentials and options are dropped. */
    public static String maskJdbcUrl(String raw) {
        if (raw == null || raw.isBlank()) return "";
        String masked = raw;
        int query = masked.indexOf('?');
        if (query >= 0) masked = masked.substring(0, query);
        int options = masked.indexOf(';');
        if (options >= 0) masked = masked.substring(0, options);
        return JDBC_USERINFO_PATTERN.matcher(masked).replaceFirst("$1");
    }

    /**
     * Reads Linux container memory usage and limit (MB) from cgroup v2 or v1 when running inside
     * Docker / Hugging Face Spaces so telemetry reflects the full container RAM (e.g., 16 GB) rather
     * than only the JVM heap or host physical memory.
     */
    private long[] readCgroupMemoryMb() {
        long[] v2 = readCgroupPairMb(
                Path.of("/sys/fs/cgroup/memory.current"),
                Path.of("/sys/fs/cgroup/memory.max"));
        if (v2 != null) {
            return v2;
        }
        return readCgroupPairMb(
                Path.of("/sys/fs/cgroup/memory/memory.usage_in_bytes"),
                Path.of("/sys/fs/cgroup/memory/memory.limit_in_bytes"));
    }

    private long[] readCgroupPairMb(Path currentPath, Path limitPath) {
        try {
            if (!Files.isReadable(currentPath) || !Files.isReadable(limitPath)) {
                return null;
            }
            String limitRaw = Files.readString(limitPath).trim();
            if (limitRaw.isEmpty() || "max".equalsIgnoreCase(limitRaw)) {
                return null;
            }
            long limitBytes = Long.parseLong(limitRaw);
            // Ignore sentinel unlimited values (~9e18 on cgroup v1)
            if (limitBytes <= 0 || limitBytes > 1024L * BYTES_PER_GB) {
                return null;
            }
            long currentBytes = Long.parseLong(Files.readString(currentPath).trim());
            long totalMb = Math.max(1L, limitBytes / BYTES_PER_MB);
            long usedMb = Math.clamp(currentBytes / BYTES_PER_MB, 1L, totalMb);
            return new long[]{usedMb, totalMb};
        } catch (Exception ex) {
            log.debug("Notice probing cgroup memory: {}", LoggingUtils.sanitize(ex.getMessage()));
            return null;
        }
    }
}
