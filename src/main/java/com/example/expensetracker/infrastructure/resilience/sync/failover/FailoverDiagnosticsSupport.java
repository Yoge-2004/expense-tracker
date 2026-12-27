package com.example.expensetracker.infrastructure.resilience.sync.failover;

import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import com.example.expensetracker.infrastructure.resilience.fallback.FallbackRecoveryCoordinator;

import java.time.Instant;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.function.Supplier;

/**
 * Secret-redacting error formatting, configuration checks, volatile-table parsing,
 * and diagnostics payload assembly supporting {@link HuggingFaceDatabaseFailoverServiceImpl}.
 */
final class FailoverDiagnosticsSupport {

    private FailoverDiagnosticsSupport() {
    }

    static String summarize(Exception e, String token, String encryptionKey) {
        String message = e == null || e.getMessage() == null || e.getMessage().isBlank()
                ? (e == null ? "Unknown error" : e.getClass().getSimpleName())
                : e.getMessage();
        message = LoggingUtils.sanitize(message);
        if (token != null && !token.isBlank() && message.contains(token)) {
            message = message.replace(token, "[REDACTED]");
        }
        if (encryptionKey != null && !encryptionKey.isBlank() && message.contains(encryptionKey)) {
            message = message.replace(encryptionKey, "[REDACTED]");
        }
        return message.length() > 300 ? message.substring(0, 300) + "…" : message;
    }

    static Set<String> parseVolatileTables(String volatileTablesCsv) {
        Set<String> set = new HashSet<>();
        for (String t : (volatileTablesCsv == null ? "" : volatileTablesCsv).split(",")) {
            if (!t.isBlank()) {
                set.add(t.trim().toLowerCase(Locale.ROOT));
            }
        }
        return set;
    }

    static String missingSettings(String token, String encryptionKey, String space) {
        StringBuilder missing = new StringBuilder();
        if (token == null || token.isBlank()) missing.append("HF_TOKEN ");
        if (encryptionKey == null || encryptionKey.isBlank()) missing.append("DB_BACKUP_KEY ");
        if (space == null || space.isBlank()) missing.append("HF_SPACE_REPO ");
        return missing.isEmpty() ? "" : "Missing: " + missing.toString().trim() + ".";
    }

    static boolean isNotConfigured(String token, String encryptionKey, String space) {
        return token == null || token.isBlank()
                || encryptionKey == null || encryptionKey.isBlank()
                || space == null || space.isBlank();
    }

    static Map<String, Object> buildDiagnostics(
            String token,
            String encryptionKey,
            String space,
            String repoType,
            String legacySpace,
            String path,
            String lastRestoredFrom,
            int knownSnapshotRows,
            boolean startupHydrated,
            Instant lastAttemptAt,
            Instant lastSuccessAt,
            Instant lastUploadAt,
            String lastError,
            Supplier<String> tokenDiagnosisSupplier,
            FallbackRecoveryCoordinator fallbackCoordinator) {
        Map<String, Object> diag = new LinkedHashMap<>();
        boolean tokenPresent = token != null && !token.isBlank();
        boolean keyPresent = encryptionKey != null && !encryptionKey.isBlank();
        boolean spacePresent = space != null && !space.isBlank();

        diag.put("space", space != null ? space : "unset");
        diag.put("repoType", repoType != null ? repoType : "space");
        diag.put("legacySpace", legacySpace != null && !legacySpace.isBlank() ? legacySpace : "unset");
        diag.put("lastRestoredFrom", lastRestoredFrom != null ? lastRestoredFrom : "none");
        diag.put("knownSnapshotRows", knownSnapshotRows);
        diag.put("tokenConfigured", tokenPresent);
        diag.put("encryptionKeyConfigured", keyPresent);
        diag.put("isConfigured", !isNotConfigured(token, encryptionKey, space));
        diag.put("startupHydrated", startupHydrated);
        diag.put("snapshotPath", path);
        diag.put("lastAttemptAt", lastAttemptAt != null ? lastAttemptAt.toString() : "never");
        diag.put("lastSuccessAt", lastSuccessAt != null ? lastSuccessAt.toString() : "never");
        diag.put("lastUploadAt", lastUploadAt != null ? lastUploadAt.toString() : "never");
        diag.put("lastError", lastError != null ? lastError : "none");

        if (!tokenPresent) {
            diag.put("statusMessage", "HF_TOKEN is missing or blank. Please set HF_TOKEN environment variable.");
        } else if (!keyPresent) {
            diag.put("statusMessage", "DB_BACKUP_KEY is missing. Database snapshots require an encryption key.");
        } else if (!spacePresent) {
            diag.put("statusMessage", "HF_SPACE_REPO is missing.");
        } else {
            String diagnosis = tokenDiagnosisSupplier.get();
            diag.put("tokenDiagnosis", diagnosis);
            diag.put("statusMessage", diagnosis);
        }
        if (fallbackCoordinator != null) {
            diag.put("fallback", fallbackCoordinator.diagnostics());
        }
        return diag;
    }
}
