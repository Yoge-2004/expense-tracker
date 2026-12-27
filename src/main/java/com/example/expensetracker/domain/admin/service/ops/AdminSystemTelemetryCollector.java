package com.example.expensetracker.domain.admin.service.ops;

import com.example.expensetracker.domain.admin.dto.ops.AdminTelemetryDto;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import com.zaxxer.hikari.HikariDataSource;
import java.io.File;
import java.lang.management.ManagementFactory;
import java.lang.management.OperatingSystemMXBean;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import javax.sql.DataSource;
import lombok.extern.slf4j.Slf4j;

/**
 * Collects JVM, container cgroup, OS, disk, and HikariCP database pool telemetry for the admin console.
 */
@Slf4j
final class AdminSystemTelemetryCollector {

    private static final long BYTES_PER_MB = 1024L * 1024L;
    private static final long BYTES_PER_GB = 1024L * 1024L * 1024L;

    private AdminSystemTelemetryCollector() {
    }

    static AdminTelemetryDto collect(DataSource dataSource, boolean virtualThreadsConfigured) {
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
            dbUrl = AdminSystemOpsServiceImpl.maskJdbcUrl(conn.getMetaData().getURL());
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
                jvmVer, uptimeSec, usedMb, maxMb, rt.availableProcessors(), activeThreads,
                virtualThreadsConfigured, dbProduct, dbUrl, activeConns, idleConns, totalConns,
                100, processCpu, systemCpu, usedPhysRam, totalPhysRam, diskUsedGb, diskTotalGb,
                diskFreeGb, peakThreads, nonHeapMb, maxPoolSize, osName
        );
    }

    private static long[] readCgroupMemoryMb() {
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

    private static long[] readCgroupPairMb(Path currentPath, Path limitPath) {
        try {
            if (!Files.isReadable(currentPath) || !Files.isReadable(limitPath)) {
                return null;
            }
            String limitRaw = Files.readString(limitPath).trim();
            if (limitRaw.isEmpty() || "max".equalsIgnoreCase(limitRaw)) {
                return null;
            }
            long limitBytes = Long.parseLong(limitRaw);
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
