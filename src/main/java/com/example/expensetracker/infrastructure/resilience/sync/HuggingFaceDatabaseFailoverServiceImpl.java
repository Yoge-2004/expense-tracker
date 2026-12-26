package com.example.expensetracker.infrastructure.resilience.sync;

import com.example.expensetracker.infrastructure.resilience.fallback.FallbackRecoveryCoordinator;
import com.example.expensetracker.infrastructure.resilience.fallback.PostRestoreHook;
import com.example.expensetracker.infrastructure.resilience.snapshot.DatabaseSnapshotService;
import com.example.expensetracker.infrastructure.resilience.snapshot.SnapshotShrinkGuard;

import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import jakarta.annotation.PreDestroy;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationStartedEvent;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.nio.file.attribute.FileAttribute;
import java.nio.file.attribute.PosixFilePermission;
import java.nio.file.attribute.PosixFilePermissions;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Properties;
import java.util.Set;
import java.util.concurrent.locks.ReentrantLock;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/**
 * Keeps the latest database snapshot in the Hugging Face Space repository.
 */
@Slf4j
@Service
public class HuggingFaceDatabaseFailoverServiceImpl implements HuggingFaceDatabaseFailoverService {

    private static final Pattern SAFE_SQLITE_IDENTIFIER = Pattern.compile("^[a-zA-Z0-9_]+$");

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
    // Visible through getDiagnostics() / GET /api/sync/hf-status, so "why is there
    // no snapshot?" no longer needs access to the Space's container logs.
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
        // Mirrors the primary's schema into the local fallback and merges or protects any writes an earlier run left behind.
        boolean keepLocalFallback = fallbackCoordinator != null && fallbackCoordinator.prepareFallback();
        boolean snapshotFound = false;
        boolean restoreSkipped = false;
        try {
            Path encrypted = createSecureTempFile(".enc");
            Path sqlite = createSecureTempFile(".sqlite");
            try {
                if (keepLocalFallback) {
                    // The local fallback holds writes Neon has not accepted yet. Restoring would DELETE them.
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
        // If snapshot does not exist on HF repo yet, immediately replicate the current database first!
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

    /**
     * Builds the ordered list of Hugging Face repositories to check when downloading a snapshot.
     * Checks the configured primary repository first, then falls back to the Space repository so
     * existing Space-hosted snapshots remain restorable after migrating to a dataset repository
     * or when {@code HF_REPO_TYPE} is left at its default.
     */
    static List<RepoTarget> buildDownloadCandidates(
            String configuredRepoType, String configuredRepo, String legacySpaceRepo) {
        List<RepoTarget> candidates = new ArrayList<>();
        String normalizedType = (configuredRepoType == null || configuredRepoType.isBlank())
                ? HuggingFaceFileClient.REPO_TYPE_SPACE
                : configuredRepoType.trim().toLowerCase(Locale.ROOT);
        String trimmedRepo = configuredRepo == null ? "" : configuredRepo.trim();
        String trimmedLegacy = legacySpaceRepo == null ? "" : legacySpaceRepo.trim();

        if (!trimmedRepo.isEmpty()) {
            candidates.add(new RepoTarget(normalizedType, trimmedRepo, true));
        }
        if (!HuggingFaceFileClient.REPO_TYPE_SPACE.equals(normalizedType)) {
            if (!trimmedLegacy.isEmpty()) {
                candidates.add(new RepoTarget(HuggingFaceFileClient.REPO_TYPE_SPACE, trimmedLegacy, false));
            }
            if (!trimmedRepo.isEmpty() && !trimmedRepo.equalsIgnoreCase(trimmedLegacy)) {
                candidates.add(new RepoTarget(HuggingFaceFileClient.REPO_TYPE_SPACE, trimmedRepo, false));
            }
        } else if (!trimmedLegacy.isEmpty() && !trimmedLegacy.equalsIgnoreCase(trimmedRepo)) {
            candidates.add(new RepoTarget(HuggingFaceFileClient.REPO_TYPE_SPACE, trimmedLegacy, false));
        }
        return candidates;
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
            // The fallback holds writes the primary has not accepted yet, and the stored snapshot is the only other copy.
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
                    // An empty export (fresh database, or the app started while Neon was
                    // unreachable and fell back to an empty local store) must never replace
                    // a good snapshot that is already in the repository.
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
                // Only Space repo commits restart the running container; Dataset repo commits never restart the Space,
                // so outage writes can be pushed continuously without waiting for minCommitIntervalMinutes.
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

    /** Package-private (not private) so it's directly unit-testable without
     *  needing a full backupCurrentDatabase() round-trip through the network. */
    static String computeSha256(Path file) throws IOException, NoSuchAlgorithmException {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        try (InputStream in = Files.newInputStream(file)) {
            byte[] buffer = new byte[8192];
            int read;
            while ((read = in.read(buffer)) != -1) {
                digest.update(buffer, 0, read);
            }
        }
        return HexFormat.of().formatHex(digest.digest());
    }

    private Set<String> volatileTables() {
        Set<String> set = new HashSet<>();
        for (String t : (volatileTablesCsv == null ? "" : volatileTablesCsv).split(",")) {
            if (!t.isBlank()) {
                set.add(t.trim().toLowerCase(Locale.ROOT));
            }
        }
        return set;
    }

    /**
     * Hash of what a user would call "the data": every table except the excluded ones and the fallback's own
     * bookkeeping (fb_*), rows and columns sorted so that export/DDL order cannot matter, table names lower-cased
     * so a Neon export and an H2 export of the same data agree. Unlike the file hash it does not change when only
     * log-like tables did.
     *
     * <p>Table names are validated by {@code SAFE_SQLITE_IDENTIFIER} and column names are escaped via
     * {@code quoteSqliteIdentifier}.</p>
     */
    @SuppressWarnings("java:S2077")
    static String contentHash(Path sqliteFile, Set<String> excludedTables)
            throws IOException, SQLException, NoSuchAlgorithmException {
        try {
            Class.forName("org.sqlite.JDBC");
        } catch (ClassNotFoundException e) {
            throw new IllegalStateException("SQLite JDBC driver not available", e);
        }
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        Properties sqliteProps = new Properties();
        sqliteProps.setProperty("open_mode", "1"); // SQLITE_OPEN_READONLY
        try (Connection c = DriverManager.getConnection("jdbc:sqlite:" + sqliteFile.toAbsolutePath(), sqliteProps)) {
            List<String> tables = new ArrayList<>();
            try (Statement s = c.createStatement();
                 ResultSet rs = s.executeQuery("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")) {
                while (rs.next()) {
                    String name = rs.getString(1);
                    if (name != null) {
                        tables.add(name);
                    }
                }
            }
            tables.sort(String.CASE_INSENSITIVE_ORDER);
            for (String table : tables) {
                String lower = table.toLowerCase(Locale.ROOT);
                if (excludedTables.contains(lower) || lower.startsWith("fb_")
                        || !SAFE_SQLITE_IDENTIFIER.matcher(table).matches()) {
                    continue;
                }

                List<String> columns = new ArrayList<>();
                try (Statement s = c.createStatement();
                     ResultSet rs = s.executeQuery("PRAGMA table_info(\"" + table + "\")")) {
                    while (rs.next()) {
                        String col = rs.getString("name");
                        if (col != null) {
                            columns.add(col);
                        }
                    }
                }
                if (columns.isEmpty()) {
                    continue;
                }
                columns.sort(String.CASE_INSENSITIVE_ORDER);

                digest.update((byte) 'T');
                updateHashField(digest, lower.getBytes(StandardCharsets.UTF_8));
                for (String column : columns) {
                    digest.update((byte) 'C');
                    updateHashField(digest, column.toLowerCase(Locale.ROOT).getBytes(StandardCharsets.UTF_8));
                }

                String quotedCols = columns.stream()
                        .map(HuggingFaceDatabaseFailoverServiceImpl::quoteSqliteIdentifier)
                        .collect(Collectors.joining(", "));
                try (Statement s = c.createStatement();
                     ResultSet rs = s.executeQuery("SELECT " + quotedCols + " FROM \"" + table + "\" ORDER BY " + quotedCols)) {
                    while (rs.next()) {
                        digest.update((byte) 'R');
                        for (int i = 1; i <= columns.size(); i++) {
                            Object value = rs.getObject(i);
                            if (value == null) {
                                digest.update((byte) 0);
                            } else {
                                digest.update((byte) 1);
                                byte[] bytes = value instanceof byte[] binary
                                        ? binary : String.valueOf(value).getBytes(StandardCharsets.UTF_8);
                                updateHashField(digest, bytes);
                            }
                        }
                    }
                }
            }
        }
        return HexFormat.of().formatHex(digest.digest());
    }

    private static String quoteSqliteIdentifier(String identifier) {
        return "\"" + identifier.replace("\"", "\"\"") + "\"";
    }

    private static void updateHashField(MessageDigest digest, byte[] value) {
        int length = value.length;
        digest.update((byte) (length >>> 24));
        digest.update((byte) (length >>> 16));
        digest.update((byte) (length >>> 8));
        digest.update((byte) length);
        digest.update(value);
    }

    /** Package-private (not private) so its file/directory permission
     *  behavior is directly unit-testable. */
    @SuppressWarnings({"java:S5443", "java:S899"})
    static Path createSecureTempFile(String suffix) throws IOException {
        final String prefix = "expense-db-";
        Path tempDir = Path.of(System.getProperty("java.io.tmpdir"), "expense-tracker-failover");
        Set<PosixFilePermission> ownerRwx = EnumSet.of(
                PosixFilePermission.OWNER_READ,
                PosixFilePermission.OWNER_WRITE,
                PosixFilePermission.OWNER_EXECUTE
        );

        if (Files.isSymbolicLink(tempDir)) {
            throw new IOException("Refusing to use symbolic link as failover temp directory: " + tempDir);
        }
        if (!Files.exists(tempDir, LinkOption.NOFOLLOW_LINKS)) {
            try {
                FileAttribute<Set<PosixFilePermission>> dirAttr = PosixFilePermissions.asFileAttribute(ownerRwx);
                Files.createDirectories(tempDir, dirAttr);
            } catch (UnsupportedOperationException _) {
                Files.createDirectories(tempDir);
                enforceOwnerOnlyDirFallback(tempDir);
            }
        } else if (!Files.isDirectory(tempDir, LinkOption.NOFOLLOW_LINKS)) {
            throw new IOException("Failover temp path exists and is not a directory: " + tempDir);
        } else {
            try {
                Files.setPosixFilePermissions(tempDir, ownerRwx);
            } catch (UnsupportedOperationException _) {
                enforceOwnerOnlyDirFallback(tempDir);
            }
        }

        try {
            FileAttribute<Set<PosixFilePermission>> fileAttr = PosixFilePermissions.asFileAttribute(
                    EnumSet.of(PosixFilePermission.OWNER_READ, PosixFilePermission.OWNER_WRITE)
            );
            return Files.createTempFile(tempDir, prefix, suffix, fileAttr);
        } catch (UnsupportedOperationException _) {
            Path file = Files.createTempFile(tempDir, prefix, suffix);
            File f = file.toFile();
            boolean rOk = f.setReadable(true, true);
            boolean wOk = f.setWritable(true, true);
            boolean xOk = f.setExecutable(false, false);
            if (!rOk || !wOk || !xOk) {
                log.debug("Notice: strict file permissions could not be fully enforced on temp file");
            }
            return file;
        }
    }

    private static void enforceOwnerOnlyDirFallback(Path tempDir) {
        File dirFile = tempDir.toFile();
        boolean rOk = dirFile.setReadable(true, true);
        boolean wOk = dirFile.setWritable(true, true);
        boolean xOk = dirFile.setExecutable(true, true);
        if (!rOk || !wOk || !xOk) {
            log.debug("Notice: strict directory permissions could not be fully enforced on temp dir");
        }
    }

    /** Names the settings that are blank, so a silent no-op becomes a readable log line. */
    private String missingSettings() {
        StringBuilder missing = new StringBuilder();
        if (token == null || token.isBlank()) missing.append("HF_TOKEN ");
        if (encryptionKey == null || encryptionKey.isBlank()) missing.append("DB_BACKUP_KEY ");
        if (space == null || space.isBlank()) missing.append("HF_SPACE_REPO ");
        return missing.isEmpty() ? "" : "Missing: " + missing.toString().trim() + ".";
    }

    private boolean isNotConfigured() {
        return token == null || token.isBlank()
                || encryptionKey == null || encryptionKey.isBlank()
                || space == null || space.isBlank();
    }

    @Override
    public Map<String, Object> getDiagnostics() {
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
        diag.put("isConfigured", !isNotConfigured());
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
            String diagnosis = inspectToken();
            diag.put("tokenDiagnosis", diagnosis);
            diag.put("statusMessage", diagnosis);
        }
        if (fallbackCoordinator != null) {
            diag.put("fallback", fallbackCoordinator.diagnostics());
        }
        return diag;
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
        if (diagnosis == null || diagnosis.isBlank()) {
            return true;
        }
        String lower = diagnosis.toLowerCase(Locale.ROOT);
        return lower.contains("unreachable") || lower.contains("timeout") || lower.contains("timed out")
                || lower.contains("failed to reach") || lower.contains("failed to verify")
                || lower.contains("interrupted") || lower.contains("connection") || lower.contains("network")
                || lower.contains("http 429") || lower.contains("http 5");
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
