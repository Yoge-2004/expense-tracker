package com.example.expensetracker.infrastructure.resilience.sync;

import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import com.example.expensetracker.infrastructure.resilience.fallback.FallbackRecoveryCoordinator;
import com.example.expensetracker.infrastructure.resilience.fallback.PostRestoreHook;
import com.example.expensetracker.infrastructure.resilience.snapshot.DatabaseSnapshotService;
import com.example.expensetracker.infrastructure.resilience.snapshot.SnapshotShrinkGuard;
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
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.NoSuchAlgorithmException;
import java.sql.SQLException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.concurrent.locks.ReentrantLock;

/**
 * Keeps the latest database snapshot in the Hugging Face Space repository.
 */
@Slf4j
@Service
public class HuggingFaceDatabaseFailoverServiceImpl implements HuggingFaceDatabaseFailoverService {

    private volatile String token;
    private volatile String space;
    private volatile String path;

    /** space (default, matches existing deployments), dataset or model. */
    private volatile String repoType;

    /** Legacy Space repository checked as a read fallback when the configured dataset repo has no snapshot yet. */
    @Value("${hf.db.legacy-space:${HF_SPACE_REPO:Yoge-2004/expense-tracker-backend}}")
    private volatile String legacySpace = "Yoge-2004/expense-tracker-backend";

    private volatile String encryptionKey;

    /** Largest drop in row count, in percent, a routine backup may cause before it is refused. */
    private volatile int maxShrinkPercent;

    /** A changed snapshot is committed to the Space (which restarts it) at most this often; shutdown is exempt. */
    private volatile int minCommitIntervalMinutes;

    /** Tables whose rows change without user edits; they ride along in a snapshot but never trigger a commit alone. */
    private volatile String volatileTablesCsv;

    private final DatabaseSnapshotService snapshotService;
    private final Clock clock;
    private final ReentrantLock backupLock = new ReentrantLock();
    private final ReentrantLock tokenInspectionLock = new ReentrantLock();
    /** Order-independent hash of the data that matters, of the snapshot stored on HF (null = unknown). */
    private volatile String lastPushedContentHash = null;
    private volatile boolean shuttingDown = false;
    private volatile boolean startupHydrated = false;
    /** Rows in the snapshot currently stored on Hugging Face (restored at startup or last pushed); 0 = unknown. */
    private volatile int knownSnapshotRows = 0;
    private volatile boolean writePermissionWarned = false;
    private volatile boolean notConfiguredWarned = false;
    private volatile boolean repoEnsured = false;
    private volatile Instant lastAttemptAt = null;
    private volatile Instant lastSuccessAt = null;
    private volatile Instant lastUploadAt = null;
    private volatile String lastError = null;
    private volatile String lastPushedChecksum = null;
    private volatile String lastMirroredChecksum = null;
    private volatile String lastRestoredFrom = null;
    private volatile String tokenDiagnosis;

    /** Optional: absent when the app runs against a single database, as in unit tests. */
    private final FallbackRecoveryCoordinator fallbackCoordinator;
    private final PostRestoreHook postRestoreHook;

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
        this.snapshotService = Objects.requireNonNull(snapshotService, "snapshotService must not be null");
        this.clock = clock != null ? clock : Clock.systemUTC();
        this.fallbackCoordinator = fallbackCoordinator;
        this.postRestoreHook = postRestoreHook;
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

    @Override
    @EventListener(ApplicationStartedEvent.class)
    public void initializeFailoverSnapshot() {
        if (isNotConfigured()) {
            log.warn("HF database failover is disabled. {} Both HF_TOKEN and DB_BACKUP_KEY must be set as "
                    + "runtime secrets on the Space (the GitHub Actions secret is a different thing).",
                    missingSettings());
            return;
        }
        String diagnosis = inspectToken();
        log.info("HF failover token scope check: {}", LoggingUtils.sanitize(diagnosis));
        boolean keepLocalFallback = fallbackCoordinator != null && fallbackCoordinator.prepareFallback();
        boolean snapshotFound = false;
        boolean restoreSkipped = false;
        try {
            Path encrypted = createSecureTempFile(".enc");
            Path sqlite = createSecureTempFile(".sqlite");
            try {
                if (keepLocalFallback) {
                    restoreSkipped = true;
                    log.warn("Snapshot restore skipped: the local fallback holds unmerged writes that must not be overwritten.");
                } else {
                    RepoTarget restoredFrom = downloadSnapshotWithFallback(encrypted);
                    if (restoredFrom != null) {
                        DatabaseSnapshotService.decrypt(encrypted, sqlite, encryptionKey);
                        String sqliteChecksum = computeSha256(sqlite);
                        String sqliteContentHash = contentHash(sqlite, volatileTables());
                        if (restoredFrom.primary()) {
                            lastPushedChecksum = sqliteChecksum;
                            lastPushedContentHash = sqliteContentHash;
                            snapshotFound = true;
                        } else {
                            log.info("Restored encrypted DB snapshot from fallback {} repository {} "
                                    + "(configured {} repository {} had no snapshot yet); will replicate to configured repo.",
                                    restoredFrom.repoType(), restoredFrom.repo(),
                                    repoType == null ? "space" : repoType, space);
                        }
                        int rows = snapshotService.importIntoFallback(sqlite);
                        knownSnapshotRows = rows;
                        lastMirroredChecksum = sqliteChecksum;
                        lastRestoredFrom = restoredFrom.repoType() + ":" + restoredFrom.repo();
                        lastError = null;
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
            lastError = "Startup snapshot restore interrupted.";
            log.error("HF database failover initialization interrupted", ie);
        } catch (Exception e) {
            lastError = summarize(e);
            log.error("Failed to initialize HF database failover", e);
        }
        if (fallbackCoordinator != null) {
            fallbackCoordinator.afterSnapshotRestored();
        }
        if (postRestoreHook != null) {
            try {
                postRestoreHook.onDatabaseRestored();
                log.info("Post-restore hook completed after failover snapshot restore.");
            } catch (Exception e) {
                log.warn("Post-restore hook notice: {}", summarize(e));
            }
        }
        startupHydrated = true;
        if (restoreSkipped) {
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

    @Override
    public boolean restoreFromHuggingFace() {
        backupLock.lock();
        try {
            if (isNotConfigured()) {
                lastError = "HF database failover is not configured. " + missingSettings();
                log.warn("HF snapshot restore skipped: {}", lastError);
                return false;
            }
            lastAttemptAt = Instant.now(clock);
            Path encrypted = createSecureTempFile(".enc");
            Path sqlite = createSecureTempFile(".sqlite");
            try {
                RepoTarget restoredFrom = downloadSnapshotWithFallback(encrypted);
                if (restoredFrom == null) {
                    lastError = "No encrypted snapshot found in Hugging Face repository " + space
                            + (legacySpace != null && !legacySpace.isBlank() && !legacySpace.equalsIgnoreCase(space)
                            ? " (or fallback Space " + legacySpace + ")" : "") + ".";
                    log.warn("Manual HF snapshot restore found no file: {}", lastError);
                    return false;
                }
                DatabaseSnapshotService.decrypt(encrypted, sqlite, encryptionKey);
                String sqliteChecksum = computeSha256(sqlite);
                String sqliteContentHash = contentHash(sqlite, volatileTables());
                int rows = snapshotService.importIntoFallback(sqlite);
                knownSnapshotRows = rows;
                lastMirroredChecksum = sqliteChecksum;
                lastRestoredFrom = restoredFrom.repoType() + ":" + restoredFrom.repo();
                if (restoredFrom.primary()) {
                    lastPushedChecksum = sqliteChecksum;
                    lastPushedContentHash = sqliteContentHash;
                }
                lastSuccessAt = Instant.now(clock);
                lastError = null;
                log.info("Manual HF snapshot restore loaded {} rows from {}:{} (SHA-256: {}).",
                        rows, restoredFrom.repoType(), restoredFrom.repo(), sqliteChecksum);
            } finally {
                Files.deleteIfExists(encrypted);
                Files.deleteIfExists(sqlite);
            }
            if (fallbackCoordinator != null) {
                fallbackCoordinator.afterSnapshotRestored();
            }
            if (postRestoreHook != null) {
                try {
                    postRestoreHook.onDatabaseRestored();
                } catch (Exception e) {
                    log.warn("Post-restore hook notice after manual HF restore: {}", summarize(e));
                }
            }
            return true;
        } catch (InterruptedException ie) {
            Thread.currentThread().interrupt();
            lastError = "Manual HF snapshot restore interrupted.";
            log.error("Manual HF snapshot restore interrupted", ie);
            return false;
        } catch (Exception e) {
            lastError = summarize(e);
            log.error("Manual HF snapshot restore failed", e);
            return false;
        } finally {
            backupLock.unlock();
        }
    }

    record RepoTarget(String repoType, String repo, boolean primary) {}

    static List<RepoTarget> buildDownloadCandidates(
            String configuredRepoType, String configuredRepo, String legacySpaceRepo) {
        return FailoverSnapshotSupport.buildDownloadCandidates(configuredRepoType, configuredRepo, legacySpaceRepo);
    }

    private RepoTarget downloadSnapshotWithFallback(Path destination) throws IOException, InterruptedException {
        List<RepoTarget> candidates = buildDownloadCandidates(repoType, space, legacySpace);
        Exception firstFailure = null;
        for (RepoTarget candidate : candidates) {
            try {
                if (HuggingFaceFileClient.download(candidate.repoType(), candidate.repo(), path, destination, token)) {
                    return candidate;
                }
            } catch (IOException | IllegalStateException e) {
                if (firstFailure == null) {
                    firstFailure = e;
                }
                log.warn("HF snapshot download from {}:{} failed ({}); trying fallback candidate if available.",
                        candidate.repoType(), candidate.repo(), summarize(e));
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

    /** Executes {@code backupCurrentDatabase} (backup current database). */
    public boolean backupCurrentDatabase(boolean force) {
        backupLock.lock();
        try {
            return runLockedBackup(force);
        } finally {
            backupLock.unlock();
        }
    }

    private boolean runLockedBackup(boolean force) {
        if (isNotConfigured()) {
            if (!notConfiguredWarned) {
                notConfiguredWarned = true;
                log.warn("HF database backup is NOT running: {} Backups need HF_TOKEN, DB_BACKUP_KEY and "
                        + "HF_SPACE_REPO to all be set.", missingSettings());
            }
            return false;
        }
        lastAttemptAt = Instant.now(clock);
        if (!force && fallbackCoordinator != null && !fallbackCoordinator.safeToOverwriteSnapshot()) {
            lastError = "Skipped: unmerged fallback writes exist, so the stored snapshot was kept.";
            log.warn("HF database backup skipped: unmerged fallback writes exist; keeping the existing snapshot.");
            return false;
        }
        try {
            Path sqlite = createSecureTempFile(".sqlite");
            Path encrypted = createSecureTempFile(".enc");
            try {
                int rows = snapshotService.exportCurrentDatabase(sqlite);
                if (rows <= 0) {
                    lastError = "Skipped: the database export had 0 rows, so the stored snapshot was not replaced.";
                    log.warn("HF database backup skipped: the export contained 0 rows; keeping the existing snapshot.");
                    return false;
                }
                if (!force && SnapshotShrinkGuard.isSuspiciousShrink(knownSnapshotRows, rows, maxShrinkPercent)) {
                    lastError = "Skipped: the export has " + rows + " rows but the stored snapshot has "
                            + knownSnapshotRows + ", so replacing it could lose data. Run a forced backup if this is intended.";
                    log.error("HF database backup REFUSED: export has {} rows, stored snapshot has {} (more than {}% smaller). "
                            + "Keeping the stored snapshot; a forced backup overrides this.",
                            rows, knownSnapshotRows, maxShrinkPercent);
                    return false;
                }
                String currentChecksum = computeSha256(sqlite);
                if (fallbackCoordinator != null && !currentChecksum.equals(lastMirroredChecksum)
                        && fallbackCoordinator.refreshFallback(sqlite)) {
                    lastMirroredChecksum = currentChecksum;
                }
                String contentHash = contentHash(sqlite, volatileTables());
                if (currentChecksum.equals(lastPushedChecksum) || contentHash.equals(lastPushedContentHash)) {
                    log.info("Database snapshot unchanged (content hash {}); skipping redundant Hugging Face backup.",
                            contentHash);
                    lastSuccessAt = Instant.now(clock);
                    lastError = null;
                    return true;
                }
                boolean commitsRestartSpace = repoType == null || "space".equalsIgnoreCase(repoType);
                if (commitsRestartSpace && !force && !shuttingDown && lastUploadAt != null && minCommitIntervalMinutes > 0
                        && Duration.between(lastUploadAt, Instant.now(clock)).toMinutes() < minCommitIntervalMinutes) {
                    lastError = null;
                    log.info("Database changed but the last commit was under {} min ago; deferring the Hugging Face upload.",
                            minCommitIntervalMinutes);
                    return false;
                }
                DatabaseSnapshotService.encrypt(sqlite, encrypted, encryptionKey);
                if (!repoEnsured) {
                    HuggingFaceFileClient.ensureRepo(repoType, space, true, token);
                    repoEnsured = true;
                }
                HuggingFaceFileClient.upload(repoType, space, path, encrypted, token);
                lastPushedChecksum = currentChecksum;
                lastPushedContentHash = contentHash;
                knownSnapshotRows = rows;
                writePermissionWarned = false;
                lastUploadAt = Instant.now(clock);
                lastSuccessAt = lastUploadAt;
                lastError = null;
                log.info("Encrypted database snapshot pushed to HF {} repository {} (SHA-256: {}, {} rows).",
                        repoType == null ? "space" : repoType, space, currentChecksum, rows);
                return true;
            } finally {
                Files.deleteIfExists(sqlite);
                Files.deleteIfExists(encrypted);
            }
        } catch (InterruptedException ie) {
            Thread.currentThread().interrupt();
            lastError = "Backup interrupted.";
            log.error("HF database backup interrupted", ie);
            return false;
        } catch (IllegalStateException ise) {
            lastError = summarize(ise);
            if (ise.getMessage() != null && ise.getMessage().contains("HTTP 403")) {
                if (!writePermissionWarned) {
                    writePermissionWarned = true;
                    String tokenStatus = inspectToken();
                    log.warn("HF database failover backup skipped (HTTP 403): HF_TOKEN lacks repository write "
                            + "permissions to {}. Token diagnosis: [{}]. "
                            + "Generate an Access Token with 'Write' role at https://huggingface.co/settings/tokens.",
                            space, LoggingUtils.sanitize(tokenStatus));
                }
                return false;
            }
            log.error("HF encrypted database backup failed", ise);
            return false;
        } catch (Exception e) {
            lastError = summarize(e);
            log.error("HF encrypted database backup failed", e);
            return false;
        }
    }

    /** One-line, length-bounded, secret-redacted description of a failure for the status endpoint. */
    String summarize(Exception e) {
        return FailoverDiagnosticsSupport.summarize(e, token, encryptionKey);
    }

    static String computeSha256(Path file) throws IOException, NoSuchAlgorithmException {
        return FailoverSnapshotSupport.computeSha256(file);
    }

    private Set<String> volatileTables() {
        return FailoverDiagnosticsSupport.parseVolatileTables(volatileTablesCsv);
    }

    static String contentHash(Path sqliteFile, Set<String> excludedTables)
            throws IOException, SQLException, NoSuchAlgorithmException {
        return FailoverSnapshotSupport.contentHash(sqliteFile, excludedTables);
    }

    static Path createSecureTempFile(String suffix) throws IOException {
        return FailoverSnapshotSupport.createSecureTempFile(suffix);
    }

    private String missingSettings() {
        return FailoverDiagnosticsSupport.missingSettings(token, encryptionKey, space);
    }

    private boolean isNotConfigured() {
        return FailoverDiagnosticsSupport.isNotConfigured(token, encryptionKey, space);
    }

    @Override
    public Map<String, Object> getDiagnostics() {
        return FailoverDiagnosticsSupport.buildDiagnostics(
                token, encryptionKey, space, repoType, legacySpace, path, lastRestoredFrom,
                knownSnapshotRows, startupHydrated, lastAttemptAt, lastSuccessAt, lastUploadAt,
                lastError, this::inspectToken, fallbackCoordinator);
    }

    private String inspectToken() {
        String cached = tokenDiagnosis;
        if (cached != null) {
            return cached;
        }
        tokenInspectionLock.lock();
        try {
            if (tokenDiagnosis == null) {
                String result = HuggingFaceFileClient.inspectToken(token);
                if (!isTransientTokenDiagnosis(result)) {
                    tokenDiagnosis = result;
                }
                return result;
            }
            return tokenDiagnosis;
        } finally {
            tokenInspectionLock.unlock();
        }
    }

    static boolean isTransientTokenDiagnosis(String diagnosis) {
        return FailoverSnapshotSupport.isTransientTokenDiagnosis(diagnosis);
    }

    /** Executes {@code onShutdown} (on shutdown). */
    @PreDestroy
    public void onShutdown() {
        shuttingDown = true;
        log.info("Application shutting down: attempting graceful database snapshot push to Hugging Face...");
        try {
            backupCurrentDatabase();
        } catch (Exception e) {
            log.warn("Graceful shutdown snapshot push could not complete: {}", summarize(e));
        }
    }
}
