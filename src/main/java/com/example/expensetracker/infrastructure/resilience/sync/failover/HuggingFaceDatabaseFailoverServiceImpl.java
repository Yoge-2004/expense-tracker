package com.example.expensetracker.infrastructure.resilience.sync.failover;


import com.example.expensetracker.infrastructure.resilience.sync.hf.HfDatabaseProperties;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import com.example.expensetracker.infrastructure.resilience.fallback.FallbackRecoveryCoordinator;
import com.example.expensetracker.infrastructure.resilience.fallback.PostRestoreHook;
import com.example.expensetracker.infrastructure.resilience.snapshot.DatabaseSnapshotService;
import jakarta.annotation.PreDestroy;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationStartedEvent;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.nio.file.Path;
import java.security.NoSuchAlgorithmException;
import java.sql.SQLException;
import java.time.Clock;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.concurrent.locks.ReentrantLock;

/**
 * Keeps the latest encrypted database snapshot synchronized with the Hugging Face repository.
 * Coordinates startup hydration, scheduled backups, manual restores, and shutdown persistence
 * via {@link FailoverSyncState}, {@link FailoverBackupExecutor}, and {@link FailoverRestoreExecutor}.
 */
@Slf4j
@Service
public class HuggingFaceDatabaseFailoverServiceImpl implements HuggingFaceDatabaseFailoverService {

    private final FailoverSyncState state;
    private final FailoverBackupExecutor backupExecutor;
    private final FailoverRestoreExecutor restoreExecutor;
    private final FallbackRecoveryCoordinator fallbackCoordinator;
    private final ReentrantLock backupLock = new ReentrantLock();

    @Autowired
    public HuggingFaceDatabaseFailoverServiceImpl(
            DatabaseSnapshotService snapshotService,
            ObjectProvider<FallbackRecoveryCoordinator> fallbackCoordinatorProvider,
            ObjectProvider<PostRestoreHook> postRestoreHookProvider,
            ObjectProvider<HfDatabaseProperties> hfPropertiesProvider,
            ObjectProvider<Clock> clockProvider) {
        this(
                snapshotService,
                fallbackCoordinatorProvider != null ? fallbackCoordinatorProvider.getIfAvailable() : null,
                postRestoreHookProvider != null ? postRestoreHookProvider.getIfAvailable() : null,
                hfPropertiesProvider != null ? hfPropertiesProvider.getIfAvailable() : null,
                clockProvider != null ? clockProvider.getIfAvailable(Clock::systemUTC) : Clock.systemUTC()
        );
    }

    public HuggingFaceDatabaseFailoverServiceImpl(
            DatabaseSnapshotService snapshotService,
            FallbackRecoveryCoordinator fallbackCoordinator,
            PostRestoreHook postRestoreHook,
            HfDatabaseProperties hfProperties,
            Clock clock) {
        DatabaseSnapshotService resolvedSnapshotService =
                Objects.requireNonNull(snapshotService, "snapshotService must not be null");
        Clock resolvedClock = clock != null ? clock : Clock.systemUTC();
        this.fallbackCoordinator = fallbackCoordinator;
        this.state = new FailoverSyncState(hfProperties);
        this.backupExecutor = new FailoverBackupExecutor(
                resolvedSnapshotService, fallbackCoordinator, resolvedClock, this.state);
        this.restoreExecutor = new FailoverRestoreExecutor(
                resolvedSnapshotService, fallbackCoordinator, postRestoreHook, resolvedClock, this.state);
    }

    public HuggingFaceDatabaseFailoverServiceImpl(
            DatabaseSnapshotService snapshotService,
            FallbackRecoveryCoordinator fallbackCoordinator,
            PostRestoreHook postRestoreHook,
            HfDatabaseProperties hfProperties) {
        this(snapshotService, fallbackCoordinator, postRestoreHook, hfProperties, null);
    }

    public HuggingFaceDatabaseFailoverServiceImpl(
            DatabaseSnapshotService snapshotService,
            FallbackRecoveryCoordinator fallbackCoordinator,
            PostRestoreHook postRestoreHook) {
        this(snapshotService, fallbackCoordinator, postRestoreHook, null, null);
    }

    public HuggingFaceDatabaseFailoverServiceImpl(DatabaseSnapshotService snapshotService) {
        this(snapshotService, (FallbackRecoveryCoordinator) null, null, null, Clock.systemUTC());
    }

    /** Configures the legacy Space repository checked as a read fallback when the dataset repo has no snapshot yet. */
    @Value("${hf.db.legacy-space:${HF_SPACE_REPO:Yoge-2004/expense-tracker-backend}}")
    void setLegacySpace(String legacySpace) {
        this.state.legacySpace = legacySpace;
    }

    @Override
    @EventListener(ApplicationStartedEvent.class)
    public void initializeFailoverSnapshot() {
        if (state.isNotConfigured()) {
            log.warn("HF database failover is disabled. {} Both HF_TOKEN and DB_BACKUP_KEY must be set as "
                    + "runtime secrets on the Space (the GitHub Actions secret is a different thing).",
                    state.missingSettings());
            return;
        }
        String diagnosis = state.inspectToken();
        log.info("HF failover token scope check: {}", LoggingUtils.sanitize(diagnosis));
        boolean keepLocalFallback = fallbackCoordinator != null && fallbackCoordinator.prepareFallback();
        boolean snapshotFound = restoreExecutor.restoreOnStartup(keepLocalFallback);
        state.startupHydrated = true;
        if (keepLocalFallback) {
            log.info("Initial backup skipped because the restore was skipped; scheduled backups continue.");
        } else if (!snapshotFound) {
            log.info("Snapshot not found on HF spaces; replicating database to HF spaces immediately...");
            backupCurrentDatabase();
        } else {
            Thread.ofVirtual().name("hf-initial-backup").start(this::backupCurrentDatabase);
        }
    }

    /** Snapshot the currently active database on schedule (default every 5 minutes; no-op if unchanged). */
    @Override
    @Scheduled(cron = "${hf.db.backup-cron:0 */5 * * * *}")
    public void scheduledBackup() {
        backupCurrentDatabase();
    }

    /** Actively probes Neon recovery in the background when operating in fallback mode. */
    @Scheduled(fixedDelayString = "${hf.db.probe-interval-ms:60000}", initialDelayString = "60000")
    public void probePrimaryRecovery() {
        if (fallbackCoordinator != null) {
            fallbackCoordinator.triggerPrimaryProbeIfFallback();
        }
    }

    @Override
    public boolean backupCurrentDatabase() {
        return backupCurrentDatabase(false);
    }

    @Override
    public boolean forceBackupCurrentDatabase() {
        log.info("Forcefully initiating Hugging Face database snapshot backup, overriding fallback lock guards.");
        return backupCurrentDatabase(true);
    }

    /** Executes {@code backupCurrentDatabase} (backup current database). */
    public boolean backupCurrentDatabase(boolean force) {
        backupLock.lock();
        try {
            return backupExecutor.runLockedBackup(force);
        } finally {
            backupLock.unlock();
        }
    }

    @Override
    public boolean restoreFromHuggingFace() {
        backupLock.lock();
        try {
            return restoreExecutor.restoreManualLocked();
        } finally {
            backupLock.unlock();
        }
    }

    @Override
    public Map<String, Object> getDiagnostics() {
        return FailoverDiagnosticsSupport.buildDiagnostics(
                state.token, state.encryptionKey, state.space, state.repoType, state.legacySpace, state.path,
                state.lastRestoredFrom, state.knownSnapshotRows, state.startupHydrated, state.lastAttemptAt,
                state.lastSuccessAt, state.lastUploadAt, state.lastError, state::inspectToken, fallbackCoordinator);
    }

    /** Executes {@code onShutdown} (on shutdown). */
    @PreDestroy
    public void onShutdown() {
        state.shuttingDown = true;
        log.info("Application shutting down: attempting graceful database snapshot push to Hugging Face...");
        try {
            backupCurrentDatabase();
        } catch (Exception e) {
            log.warn("Graceful shutdown snapshot push could not complete: {}", summarize(e));
        }
    }

    record RepoTarget(String repoType, String repo, boolean primary) {}

    String summarize(Exception e) {
        return state.summarize(e);
    }

    static List<RepoTarget> buildDownloadCandidates(
            String configuredRepoType, String configuredRepo, String legacySpaceRepo) {
        return FailoverSnapshotSupport.buildDownloadCandidates(configuredRepoType, configuredRepo, legacySpaceRepo);
    }

    static String computeSha256(Path file) throws IOException, NoSuchAlgorithmException {
        return FailoverSnapshotSupport.computeSha256(file);
    }

    static String contentHash(Path sqliteFile, Set<String> excludedTables)
            throws IOException, SQLException, NoSuchAlgorithmException {
        return FailoverSnapshotSupport.contentHash(sqliteFile, excludedTables);
    }

    static Path createSecureTempFile(String suffix) throws IOException {
        return FailoverSnapshotSupport.createSecureTempFile(suffix);
    }

    static boolean isTransientTokenDiagnosis(String diagnosis) {
        return FailoverSnapshotSupport.isTransientTokenDiagnosis(diagnosis);
    }
}
