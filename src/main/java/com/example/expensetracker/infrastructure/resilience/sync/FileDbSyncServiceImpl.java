package com.example.expensetracker.infrastructure.resilience.sync;


import com.example.expensetracker.infrastructure.resilience.sync.failover.HuggingFaceDatabaseFailoverService;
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

    /** Pulls the encrypted snapshot from Hugging Face and restores it into the fallback store. */
    @Override
    public Map<String, Object> downloadJsonBackupFromHuggingFace() {
        backupLock.lock();
        try {
            log.info("Triggered downloadJsonBackupFromHuggingFace via facade");
            boolean restored = failoverService.restoreFromHuggingFace();
            Map<String, Object> diag = failoverService.getDiagnostics();
            Object lastError = diag != null ? diag.get("lastError") : null;
            Object statusMsg = diag != null ? diag.get("statusMessage") : null;
            String diagnosis = (lastError != null && !"none".equals(String.valueOf(lastError)))
                    ? String.valueOf(lastError)
                    : (statusMsg != null ? String.valueOf(statusMsg) : "Unknown error");

            Map<String, Object> result = new LinkedHashMap<>();
            result.put("status", restored ? "success" : "error");
            result.put("diagnostics", diag != null ? diag : Map.of());
            result.put("message", restored
                    ? "Encrypted database snapshot pulled from Hugging Face and restored successfully."
                    : "Encrypted database snapshot pull from Hugging Face failed. Diagnosis: " + diagnosis);
            return result;
        } finally {
            backupLock.unlock();
        }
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
        Object lastError = diag != null ? diag.get("lastError") : null;
        Object statusMsg = diag != null ? diag.get("statusMessage") : null;
        String diagnosis = (lastError != null && !"none".equals(String.valueOf(lastError)))
                ? String.valueOf(lastError)
                : (statusMsg != null ? String.valueOf(statusMsg) : "Unknown error");
        result.put("status", success ? "success" : "error");
        result.put("diagnostics", diag != null ? diag : Map.of());
        result.put("message", success ? operation + " completed successfully."
                : operation + " failed. Diagnosis: " + diagnosis);
        return result;
    }
}
