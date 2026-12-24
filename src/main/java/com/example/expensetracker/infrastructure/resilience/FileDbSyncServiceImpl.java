package com.example.expensetracker.infrastructure.resilience;

import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Objects;
import java.util.concurrent.locks.ReentrantLock;

/**
 * Implementation of FileDbSyncService providing backward-compatible facade for legacy sync endpoints.
 * Database backup persistence is exclusively handled by the encrypted
 * Hugging Face snapshot/failover service.
 */
@Slf4j
@Service
public class FileDbSyncServiceImpl implements FileDbSyncService {

    private final HuggingFaceDatabaseFailoverService failoverService;
    private final ReentrantLock backupLock = new ReentrantLock();

    public FileDbSyncServiceImpl(HuggingFaceDatabaseFailoverService failoverService) {
        this.failoverService = Objects.requireNonNull(failoverService, "failoverService must not be null");
    }

    /** Legacy name retained for API compatibility; creates an encrypted HF snapshot. */
    @Override
    public Map<String, Object> syncDbToFile() {
        backupLock.lock();
        try {
            log.info("Triggered syncDbToFile via facade");
            return backupResult("Database snapshot → Hugging Face");
        } finally {
            backupLock.unlock();
        }
    }

    /** Plaintext file imports are intentionally disabled. */
    @Override
    public Map<String, Object> syncFileToDb() {
        log.info("syncFileToDb invoked; plaintext file sync is intentionally disabled");
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("status", "skipped");
        result.put("message",
                "Plaintext file-to-database sync is disabled; "
                        + "encrypted Hugging Face failover hydration is used instead.");
        return result;
    }

    /** Legacy endpoint compatibility: push the encrypted snapshot to Hugging Face. */
    @Override
    public Map<String, Object> pushJsonBackupToHuggingFace() {
        backupLock.lock();
        try {
            log.info("Triggered pushJsonBackupToHuggingFace via facade");
            return backupResult("Encrypted database snapshot → Hugging Face");
        } finally {
            backupLock.unlock();
        }
    }

    /** Legacy endpoint compatibility: hydration is managed by the failover service. */
    @Override
    public Map<String, Object> downloadJsonBackupFromHuggingFace() {
        log.info("downloadJsonBackupFromHuggingFace invoked; hydration managed by failover service at startup");
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("status", "managed");
        result.put("message",
                "Encrypted Hugging Face snapshot hydration is managed "
                        + "by the failover service during application startup.");
        return result;
    }

    @Override
    public Map<String, Object> getHuggingFaceStatus() {
        return failoverService.getDiagnostics();
    }

    private Map<String, Object> backupResult(String operation) {
        Map<String, Object> result = new LinkedHashMap<>();
        // Back up first, then read diagnostics, so lastError/lastSuccessAt in the
        // response describe the attempt that was just made.
        boolean success = failoverService.forceBackupCurrentDatabase();
        Map<String, Object> diag = failoverService.getDiagnostics();
        Object statusMsg = diag != null ? diag.get("statusMessage") : null;
        result.put("status", success ? "success" : "error");
        result.put("diagnostics", diag != null ? diag : Map.of());
        result.put("message", success ? operation + " completed successfully."
                : operation + " failed. Diagnosis: " + (statusMsg != null ? statusMsg : "Unknown error"));
        return result;
    }
}
