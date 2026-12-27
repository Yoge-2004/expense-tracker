package com.example.expensetracker.infrastructure.resilience.sync.hf;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.util.Locale;
import java.util.Set;

/**
 * Type-safe configuration properties record for Hugging Face database backup and failover resilience.
 *
 * @author Yogeshwaran
 */
@ConfigurationProperties(prefix = "hf.db")
public record HfDatabaseProperties(
        String token,
        String space,
        String path,
        String repoType,
        String encryptionKey,
        Integer maxShrinkPercent,
        Integer minCommitIntervalMinutes,
        String volatileTables
) {
    private static final int MAX_SHRINK_PERCENT = 100;
    private static final int MAX_COMMIT_INTERVAL_MINUTES = 10_080; // 7 days
    private static final Set<String> VALID_REPO_TYPES = Set.of("space", "dataset", "model");

    private static final String DEFAULT_SPACE = "Yoge-2004/expense-tracker-backend";
    private static final String DEFAULT_PATH = "database/expense_tracker.sqlite.enc";
    private static final String DEFAULT_VOLATILE = "webauthn_challenges,password_reset_otp,platform_daily_metrics,app_notifications,admin_audit_logs,monthly_report_logs,device_tokens";

    public HfDatabaseProperties {
        if (space == null || space.isBlank()) space = DEFAULT_SPACE;
        if (path == null || path.isBlank()) path = DEFAULT_PATH;
        String normalizedRepoType = repoType == null ? "" : repoType.trim().toLowerCase(Locale.ROOT);
        repoType = VALID_REPO_TYPES.contains(normalizedRepoType) ? normalizedRepoType : "space";

        if (maxShrinkPercent == null || maxShrinkPercent <= 0) {
            maxShrinkPercent = 30;
        } else if (maxShrinkPercent > MAX_SHRINK_PERCENT) {
            maxShrinkPercent = MAX_SHRINK_PERCENT;
        }
        if (minCommitIntervalMinutes == null || minCommitIntervalMinutes < 0) {
            minCommitIntervalMinutes = 30;
        } else if (minCommitIntervalMinutes > MAX_COMMIT_INTERVAL_MINUTES) {
            minCommitIntervalMinutes = MAX_COMMIT_INTERVAL_MINUTES;
        }
        if (volatileTables == null || volatileTables.isBlank()) volatileTables = DEFAULT_VOLATILE;
        if (token == null) token = "";
        if (encryptionKey == null) encryptionKey = "";
    }

    @Override
    public String toString() {
        return "HfDatabaseProperties["
                + "token=" + (token.isBlank() ? "" : "[REDACTED]")
                + ", space=" + space
                + ", path=" + path
                + ", repoType=" + repoType
                + ", encryptionKey=" + (encryptionKey.isBlank() ? "" : "[REDACTED]")
                + ", maxShrinkPercent=" + maxShrinkPercent
                + ", minCommitIntervalMinutes=" + minCommitIntervalMinutes
                + ", volatileTables=" + volatileTables
                + "]";
    }
}
