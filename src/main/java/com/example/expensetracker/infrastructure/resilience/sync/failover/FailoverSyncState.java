package com.example.expensetracker.infrastructure.resilience.sync.failover;


import com.example.expensetracker.infrastructure.resilience.sync.hf.HfDatabaseProperties;
import com.example.expensetracker.infrastructure.resilience.sync.hf.HuggingFaceFileClient;
import java.time.Instant;
import java.util.Set;
import java.util.concurrent.locks.ReentrantLock;

/**
 * Holds configuration and synchronized runtime state for Hugging Face database failover sync.
 */
final class FailoverSyncState {

    volatile String token;
    volatile String space;
    volatile String path;
    volatile String repoType;
    volatile String legacySpace = "Yoge-2004/expense-tracker-backend";
    volatile String encryptionKey;
    volatile int maxShrinkPercent;
    volatile int minCommitIntervalMinutes;
    volatile String volatileTablesCsv;

    volatile String lastPushedContentHash = null;
    volatile boolean shuttingDown = false;
    volatile boolean startupHydrated = false;
    volatile int knownSnapshotRows = 0;
    volatile boolean writePermissionWarned = false;
    volatile boolean notConfiguredWarned = false;
    volatile boolean repoEnsured = false;
    volatile Instant lastAttemptAt = null;
    volatile Instant lastSuccessAt = null;
    volatile Instant lastUploadAt = null;
    volatile String lastError = null;
    volatile String lastPushedChecksum = null;
    volatile String lastMirroredChecksum = null;
    volatile String lastRestoredFrom = null;
    volatile String tokenDiagnosis = null;

    private final ReentrantLock tokenInspectionLock = new ReentrantLock();

    FailoverSyncState(HfDatabaseProperties hfProperties) {
        HfDatabaseProperties settings = hfProperties != null
                ? hfProperties
                : new HfDatabaseProperties(null, null, null, null, null, null, null, null);
        this.token = settings.token();
        this.space = settings.space();
        this.path = settings.path();
        this.repoType = settings.repoType();
        this.encryptionKey = settings.encryptionKey();
        this.maxShrinkPercent = settings.maxShrinkPercent();
        this.minCommitIntervalMinutes = settings.minCommitIntervalMinutes();
        this.volatileTablesCsv = settings.volatileTables();
    }

    String summarize(Exception e) {
        return FailoverDiagnosticsSupport.summarize(e, token, encryptionKey);
    }

    Set<String> volatileTables() {
        return FailoverDiagnosticsSupport.parseVolatileTables(volatileTablesCsv);
    }

    String missingSettings() {
        return FailoverDiagnosticsSupport.missingSettings(token, encryptionKey, space);
    }

    boolean isNotConfigured() {
        return FailoverDiagnosticsSupport.isNotConfigured(token, encryptionKey, space);
    }

    String inspectToken() {
        String cached = tokenDiagnosis;
        if (cached != null) {
            return cached;
        }
        tokenInspectionLock.lock();
        try {
            if (tokenDiagnosis == null) {
                String result = HuggingFaceFileClient.inspectToken(token);
                if (!FailoverSnapshotSupport.isTransientTokenDiagnosis(result)) {
                    tokenDiagnosis = result;
                }
                return result;
            }
            return tokenDiagnosis;
        } finally {
            tokenInspectionLock.unlock();
        }
    }
}
