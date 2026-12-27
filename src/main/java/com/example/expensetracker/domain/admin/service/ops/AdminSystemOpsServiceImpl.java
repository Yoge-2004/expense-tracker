package com.example.expensetracker.domain.admin.service.ops;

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
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.regex.Pattern;
import javax.sql.DataSource;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;

/**
 * Implementation of {@link AdminSystemOpsService}.
 *
 * @author Yogeshwaran
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class AdminSystemOpsServiceImpl implements AdminSystemOpsService {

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
        return AdminSystemTelemetryCollector.collect(dataSource, virtualThreadsConfigured);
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
}
