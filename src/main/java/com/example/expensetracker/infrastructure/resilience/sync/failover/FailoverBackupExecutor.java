package com.example.expensetracker.infrastructure.resilience.sync.failover;


import com.example.expensetracker.infrastructure.resilience.sync.hf.HuggingFaceFileClient;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import com.example.expensetracker.infrastructure.resilience.fallback.FallbackRecoveryCoordinator;
import com.example.expensetracker.infrastructure.resilience.snapshot.DatabaseSnapshotService;
import com.example.expensetracker.infrastructure.resilience.snapshot.SnapshotShrinkGuard;
import lombok.extern.slf4j.Slf4j;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;

/**
 * Executes encrypted database snapshot exports, shrink-guard checks, deduplication, and
 * uploads to the configured Hugging Face repository.
 */
@Slf4j
final class FailoverBackupExecutor {

    private final DatabaseSnapshotService snapshotService;
    private final FallbackRecoveryCoordinator fallbackCoordinator;
    private final Clock clock;
    private final FailoverSyncState state;

    FailoverBackupExecutor(
            DatabaseSnapshotService snapshotService,
            FallbackRecoveryCoordinator fallbackCoordinator,
            Clock clock,
            FailoverSyncState state) {
        this.snapshotService = snapshotService;
        this.fallbackCoordinator = fallbackCoordinator;
        this.clock = clock;
        this.state = state;
    }

    boolean runLockedBackup(boolean force) {
        if (state.isNotConfigured()) {
            if (!state.notConfiguredWarned) {
                state.notConfiguredWarned = true;
                log.warn("HF database backup is NOT running: {} Backups need HF_TOKEN, DB_BACKUP_KEY and "
                        + "HF_SPACE_REPO to all be set.", state.missingSettings());
            }
            return false;
        }
        state.lastAttemptAt = Instant.now(clock);
        if (!force && fallbackCoordinator != null && !fallbackCoordinator.safeToOverwriteSnapshot()) {
            state.lastError = "Skipped: unmerged fallback writes exist, so the stored snapshot was kept.";
            log.warn("HF database backup skipped: unmerged fallback writes exist; keeping the existing snapshot.");
            return false;
        }
        try {
            Path sqlite = FailoverSnapshotSupport.createSecureTempFile(".sqlite");
            Path encrypted = FailoverSnapshotSupport.createSecureTempFile(".enc");
            try {
                return exportAndUpload(sqlite, encrypted, force);
            } finally {
                Files.deleteIfExists(sqlite);
                Files.deleteIfExists(encrypted);
            }
        } catch (InterruptedException ie) {
            Thread.currentThread().interrupt();
            state.lastError = "Backup interrupted.";
            log.error("HF database backup interrupted", ie);
            return false;
        } catch (IllegalStateException ise) {
            return handleUploadStateFailure(ise);
        } catch (Exception e) {
            state.lastError = state.summarize(e);
            log.error("HF encrypted database backup failed", e);
            return false;
        }
    }

    private boolean exportAndUpload(Path sqlite, Path encrypted, boolean force) throws Exception {
        int rows = snapshotService.exportCurrentDatabase(sqlite);
        if (rows <= 0) {
            state.lastError = "Skipped: the database export had 0 rows, so the stored snapshot was not replaced.";
            log.warn("HF database backup skipped: the export contained 0 rows; keeping the existing snapshot.");
            return false;
        }
        if (!force && SnapshotShrinkGuard.isSuspiciousShrink(state.knownSnapshotRows, rows, state.maxShrinkPercent)) {
            state.lastError = "Skipped: the export has " + rows + " rows but the stored snapshot has "
                    + state.knownSnapshotRows + ", so replacing it could lose data. Run a forced backup if this is intended.";
            log.error("HF database backup REFUSED: export has {} rows, stored snapshot has {} (more than {}% smaller). "
                    + "Keeping the stored snapshot; a forced backup overrides this.",
                    rows, state.knownSnapshotRows, state.maxShrinkPercent);
            return false;
        }
        String currentChecksum = FailoverSnapshotSupport.computeSha256(sqlite);
        if (fallbackCoordinator != null && !currentChecksum.equals(state.lastMirroredChecksum)
                && fallbackCoordinator.refreshFallback(sqlite)) {
            state.lastMirroredChecksum = currentChecksum;
        }
        String contentHash = FailoverSnapshotSupport.contentHash(sqlite, state.volatileTables());
        if (currentChecksum.equals(state.lastPushedChecksum) || contentHash.equals(state.lastPushedContentHash)) {
            log.info("Database snapshot unchanged (content hash {}); skipping redundant Hugging Face backup.", contentHash);
            state.lastSuccessAt = Instant.now(clock);
            state.lastError = null;
            return true;
        }
        boolean commitsRestartSpace = state.repoType == null || "space".equalsIgnoreCase(state.repoType);
        if (commitsRestartSpace && !force && !state.shuttingDown && state.lastUploadAt != null
                && state.minCommitIntervalMinutes > 0
                && Duration.between(state.lastUploadAt, Instant.now(clock)).toMinutes() < state.minCommitIntervalMinutes) {
            state.lastError = null;
            log.info("Database changed but the last commit was under {} min ago; deferring the Hugging Face upload.",
                    state.minCommitIntervalMinutes);
            return false;
        }
        DatabaseSnapshotService.encrypt(sqlite, encrypted, state.encryptionKey);
        if (!state.repoEnsured) {
            HuggingFaceFileClient.ensureRepo(state.repoType, state.space, true, state.token);
            state.repoEnsured = true;
        }
        HuggingFaceFileClient.upload(state.repoType, state.space, state.path, encrypted, state.token);
        state.lastPushedChecksum = currentChecksum;
        state.lastPushedContentHash = contentHash;
        state.knownSnapshotRows = rows;
        state.writePermissionWarned = false;
        state.lastUploadAt = Instant.now(clock);
        state.lastSuccessAt = state.lastUploadAt;
        state.lastError = null;
        log.info("Encrypted database snapshot pushed to HF {} repository {} (SHA-256: {}, {} rows).",
                state.repoType == null ? "space" : state.repoType, state.space, currentChecksum, rows);
        return true;
    }

    private boolean handleUploadStateFailure(IllegalStateException ise) {
        state.lastError = state.summarize(ise);
        if (ise.getMessage() != null && ise.getMessage().contains("HTTP 403")) {
            if (!state.writePermissionWarned) {
                state.writePermissionWarned = true;
                String tokenStatus = state.inspectToken();
                log.warn("HF database failover backup skipped (HTTP 403): HF_TOKEN lacks repository write "
                        + "permissions to {}. Token diagnosis: [{}]. "
                        + "Generate an Access Token with 'Write' role at https://huggingface.co/settings/tokens.",
                        state.space, LoggingUtils.sanitize(tokenStatus));
            }
            return false;
        }
        log.error("HF encrypted database backup failed", ise);
        return false;
    }
}
