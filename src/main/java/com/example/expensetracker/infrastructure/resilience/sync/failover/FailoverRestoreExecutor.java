package com.example.expensetracker.infrastructure.resilience.sync.failover;


import com.example.expensetracker.infrastructure.resilience.sync.hf.HuggingFaceFileClient;
import com.example.expensetracker.infrastructure.resilience.fallback.FallbackRecoveryCoordinator;
import com.example.expensetracker.infrastructure.resilience.fallback.PostRestoreHook;
import com.example.expensetracker.infrastructure.resilience.snapshot.DatabaseSnapshotService;
import lombok.extern.slf4j.Slf4j;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.util.List;

/**
 * Executes startup and manual encrypted database snapshot downloads and restores from
 * Hugging Face repositories, invoking post-restore hooks when complete.
 */
@Slf4j
final class FailoverRestoreExecutor {

    private final DatabaseSnapshotService snapshotService;
    private final FallbackRecoveryCoordinator fallbackCoordinator;
    private final PostRestoreHook postRestoreHook;
    private final Clock clock;
    private final FailoverSyncState state;

    FailoverRestoreExecutor(
            DatabaseSnapshotService snapshotService,
            FallbackRecoveryCoordinator fallbackCoordinator,
            PostRestoreHook postRestoreHook,
            Clock clock,
            FailoverSyncState state) {
        this.snapshotService = snapshotService;
        this.fallbackCoordinator = fallbackCoordinator;
        this.postRestoreHook = postRestoreHook;
        this.clock = clock;
        this.state = state;
    }

    boolean restoreOnStartup(boolean keepLocalFallback) {
        boolean snapshotFound = false;
        try {
            Path encrypted = FailoverSnapshotSupport.createSecureTempFile(".enc");
            Path sqlite = FailoverSnapshotSupport.createSecureTempFile(".sqlite");
            try {
                if (keepLocalFallback) {
                    log.warn("Snapshot restore skipped: the local fallback holds unmerged writes that must not be overwritten.");
                } else {
                    HuggingFaceDatabaseFailoverServiceImpl.RepoTarget restoredFrom = downloadSnapshotWithFallback(encrypted);
                    if (restoredFrom != null) {
                        DatabaseSnapshotService.decrypt(encrypted, sqlite, state.encryptionKey);
                        String sqliteChecksum = FailoverSnapshotSupport.computeSha256(sqlite);
                        String sqliteContentHash = FailoverSnapshotSupport.contentHash(sqlite, state.volatileTables());
                        if (restoredFrom.primary()) {
                            state.lastPushedChecksum = sqliteChecksum;
                            state.lastPushedContentHash = sqliteContentHash;
                            snapshotFound = true;
                        } else {
                            log.info("Restored encrypted DB snapshot from fallback {} repository {} "
                                    + "(configured {} repository {} had no snapshot yet); will replicate to configured repo.",
                                    restoredFrom.repoType(), restoredFrom.repo(),
                                    state.repoType == null ? "space" : state.repoType, state.space);
                        }
                        int rows = snapshotService.importIntoFallback(sqlite);
                        state.knownSnapshotRows = rows;
                        state.lastMirroredChecksum = sqliteChecksum;
                        state.lastRestoredFrom = restoredFrom.repoType() + ":" + restoredFrom.repo();
                        state.lastError = null;
                        log.info("HF encrypted DB snapshot loaded into local failover store from {}:{}: {} rows (SHA-256: {}).",
                                restoredFrom.repoType(), restoredFrom.repo(), rows, sqliteChecksum);
                    } else {
                        log.info("No HF database snapshot exists yet; will replicate database to HF spaces immediately.");
                    }
                }
            } finally {
                Files.deleteIfExists(encrypted);
                Files.deleteIfExists(sqlite);
            }
        } catch (InterruptedException ie) {
            Thread.currentThread().interrupt();
            state.lastError = "Startup snapshot restore interrupted.";
            log.error("HF database failover initialization interrupted", ie);
        } catch (Exception e) {
            state.lastError = state.summarize(e);
            log.error("Failed to initialize HF database failover", e);
        }
        runPostRestoreCallbacks(false);
        return snapshotFound;
    }

    boolean restoreManualLocked() {
        if (state.isNotConfigured()) {
            state.lastError = "HF database failover is not configured. " + state.missingSettings();
            log.warn("HF snapshot restore skipped: {}", state.lastError);
            return false;
        }
        state.lastAttemptAt = Instant.now(clock);
        try {
            Path encrypted = FailoverSnapshotSupport.createSecureTempFile(".enc");
            Path sqlite = FailoverSnapshotSupport.createSecureTempFile(".sqlite");
            try {
                HuggingFaceDatabaseFailoverServiceImpl.RepoTarget restoredFrom = downloadSnapshotWithFallback(encrypted);
                if (restoredFrom == null) {
                    state.lastError = "No encrypted snapshot found in Hugging Face repository " + state.space
                            + (state.legacySpace != null && !state.legacySpace.isBlank()
                                    && !state.legacySpace.equalsIgnoreCase(state.space)
                            ? " (or fallback Space " + state.legacySpace + ")" : "") + ".";
                    log.warn("Manual HF snapshot restore found no file: {}", state.lastError);
                    return false;
                }
                DatabaseSnapshotService.decrypt(encrypted, sqlite, state.encryptionKey);
                String sqliteChecksum = FailoverSnapshotSupport.computeSha256(sqlite);
                String sqliteContentHash = FailoverSnapshotSupport.contentHash(sqlite, state.volatileTables());
                int rows = snapshotService.importIntoFallback(sqlite);
                state.knownSnapshotRows = rows;
                state.lastMirroredChecksum = sqliteChecksum;
                state.lastRestoredFrom = restoredFrom.repoType() + ":" + restoredFrom.repo();
                if (restoredFrom.primary()) {
                    state.lastPushedChecksum = sqliteChecksum;
                    state.lastPushedContentHash = sqliteContentHash;
                }
                state.lastSuccessAt = Instant.now(clock);
                state.lastError = null;
                log.info("Manual HF snapshot restore loaded {} rows from {}:{} (SHA-256: {}).",
                        rows, restoredFrom.repoType(), restoredFrom.repo(), sqliteChecksum);
            } finally {
                Files.deleteIfExists(encrypted);
                Files.deleteIfExists(sqlite);
            }
            runPostRestoreCallbacks(true);
            return true;
        } catch (InterruptedException ie) {
            Thread.currentThread().interrupt();
            state.lastError = "Manual HF snapshot restore interrupted.";
            log.error("Manual HF snapshot restore interrupted", ie);
            return false;
        } catch (Exception e) {
            state.lastError = state.summarize(e);
            log.error("Manual HF snapshot restore failed", e);
            return false;
        }
    }

    private void runPostRestoreCallbacks(boolean manual) {
        if (fallbackCoordinator != null) {
            fallbackCoordinator.afterSnapshotRestored();
        }
        if (postRestoreHook != null) {
            try {
                postRestoreHook.onDatabaseRestored();
                if (!manual) {
                    log.info("Post-restore hook completed after failover snapshot restore.");
                }
            } catch (Exception e) {
                log.warn(manual ? "Post-restore hook notice after manual HF restore: {}"
                        : "Post-restore hook notice: {}", state.summarize(e));
            }
        }
    }

    private HuggingFaceDatabaseFailoverServiceImpl.RepoTarget downloadSnapshotWithFallback(Path destination)
            throws IOException, InterruptedException {
        List<HuggingFaceDatabaseFailoverServiceImpl.RepoTarget> candidates =
                FailoverSnapshotSupport.buildDownloadCandidates(state.repoType, state.space, state.legacySpace);
        Exception firstFailure = null;
        for (HuggingFaceDatabaseFailoverServiceImpl.RepoTarget candidate : candidates) {
            try {
                if (HuggingFaceFileClient.download(candidate.repoType(), candidate.repo(), state.path, destination, state.token)) {
                    return candidate;
                }
            } catch (IOException | IllegalStateException e) {
                if (firstFailure == null) {
                    firstFailure = e;
                }
                log.warn("HF snapshot download from {}:{} failed ({}); trying fallback candidate if available.",
                        candidate.repoType(), candidate.repo(), state.summarize(e));
            }
        }
        if (firstFailure instanceof IOException ioe) {
            throw ioe;
        }
        if (firstFailure instanceof IllegalStateException ise) {
            throw ise;
        }
        return null;
    }
}
