package com.example.expensetracker.infrastructure.resilience.fallback;


import com.example.expensetracker.infrastructure.resilience.fallback.sync.FallbackSyncEngine;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import com.example.expensetracker.infrastructure.resilience.snapshot.DatabaseSnapshotService;
import com.example.expensetracker.infrastructure.resilience.sync.SyncResult;
import java.io.File;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.FileAttribute;
import java.nio.file.attribute.PosixFilePermission;
import java.nio.file.attribute.PosixFilePermissions;
import java.sql.Connection;
import java.sql.DatabaseMetaData;
import java.sql.ResultSet;
import java.sql.Statement;
import javax.sql.DataSource;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.locks.ReentrantLock;
import java.util.function.Predicate;
import java.util.regex.Pattern;
import lombok.extern.slf4j.Slf4j;

/**
 * Package-private support utilities for {@link FallbackRecoveryCoordinator}:
 * owner-only temp snapshot export, operator diagnostics assembly, error sanitization,
 * and PostgreSQL WebAuthn + entity column schema repair (SRP).
 */
@Slf4j
final class FallbackRecoverySupport {

    private static final Pattern SQL_IDENTIFIER_PATTERN = Pattern.compile("^[a-zA-Z0-9_]+$");
    private static final Pattern CREDENTIAL_IN_URL_PATTERN = Pattern.compile("(://)[^/@\\s]*@");
    private static final Pattern SECRET_PARAM_PATTERN =
            Pattern.compile("(?i)(password|token|secret|api[_-]?key)=[^&;\\s]+");
    private static final Set<PosixFilePermission> POSIX_OWNER_RW = PosixFilePermissions.fromString("rw-------");

    private FallbackRecoverySupport() {}

    @SuppressWarnings("java:S5443") // Temp file is created with owner-only POSIX permissions (rw-------) with permission fallback
    static void exportAndRefreshAfterRecovery(
            DatabaseSnapshotService snapshotService,
            Predicate<Path> refreshFallback) {
        if (snapshotService == null) {
            return;
        }
        Path export = null;
        try {
            try {
                FileAttribute<Set<PosixFilePermission>> attr = PosixFilePermissions.asFileAttribute(POSIX_OWNER_RW);
                export = Files.createTempFile("fallback-refresh-", ".sqlite", attr);
            } catch (UnsupportedOperationException | SecurityException _) {
                export = Files.createTempFile("fallback-refresh-", ".sqlite");
                File f = export.toFile();
                boolean cleared = f.setReadable(false, false) && f.setWritable(false, false);
                boolean ownerOnly = f.setReadable(true, true) && f.setWritable(true, true);
                if (!cleared || !ownerOnly) {
                    log.debug("Notice: strict file permissions could not be fully enforced on temp fallback export");
                }
            }
            int rows = snapshotService.exportCurrentDatabase(export);
            if (rows > 0) {
                refreshFallback.test(export);
            }
        } catch (Exception e) {
            log.warn("Could not re-mirror the fallback right after recovery: {}", sanitizeMessage(e));
        } finally {
            if (export != null) {
                try {
                    Files.deleteIfExists(export);
                } catch (Exception _) {
                    // temp file; the OS cleans it up eventually
                }
            }
        }
    }

    static Map<String, Object> buildDiagnostics(
            ResilientRoutingDataSource routing,
            FallbackSyncEngine engine,
            ReentrantLock lock,
            Instant lastRefreshAt,
            Instant lastSyncAt,
            SyncResult lastResult,
            String lastError) {
        Map<String, Object> info = new LinkedHashMap<>();
        if (routing == null) {
            info.put("mode", "SINGLE_DATABASE");
            return info;
        }
        info.put("mode", routing.mode().name());
        info.put("lastModeChange", routing.lastModeChange() != null ? routing.lastModeChange().toString() : "unknown");
        info.put("lastRecoveryError", routing.lastRecoveryError() != null ? routing.lastRecoveryError() : "none");
        info.put("lastRefreshAt", lastRefreshAt != null ? lastRefreshAt.toString() : "never");
        info.put("lastSyncAt", lastSyncAt != null ? lastSyncAt.toString() : "never");
        if (lastResult != null) {
            info.put("lastSync", Map.of(
                    "inserted", lastResult.inserted(),
                    "updated", lastResult.updated(),
                    "deleted", lastResult.deleted(),
                    "alreadyPresent", lastResult.skipped(),
                    "conflicts", lastResult.conflicts()));
        }
        info.put("lastError", lastError != null ? lastError : "none");
        if (lock.tryLock()) {
            try (Connection fallback = routing.fallbackDataSource().getConnection()) {
                info.put("pendingFallbackChanges", engine.pendingChanges(fallback));
                info.put("conflictsAwaitingReview", engine.conflictCount(fallback));
            } catch (Exception _) {
                info.put("pendingFallbackChanges", "unknown");
            } finally {
                lock.unlock();
            }
        }
        return info;
    }

    static String sanitizeMessage(Exception e) {
        if (e == null || e.getMessage() == null) {
            return e == null ? "UnknownError" : e.getClass().getSimpleName();
        }
        String sanitized = LoggingUtils.sanitize(e.getMessage());
        sanitized = CREDENTIAL_IN_URL_PATTERN.matcher(sanitized).replaceAll("$1***@");
        sanitized = SECRET_PARAM_PATTERN.matcher(sanitized).replaceAll("$1=***");
        return sanitized.length() > 300 ? sanitized.substring(0, 300) : sanitized;
    }

    static SyncResult reconcileRestoredFallback(
            FallbackSyncEngine engine, Connection fallback, DataSource primaryDs, PrimarySchemaRepairer schemaRepairer) {
        if (primaryDs == null) {
            return null;
        }
        try (Connection primary = primaryDs.getConnection()) {
            repairPostgresSchema(primary, schemaRepairer);
            SyncResult r = engine.reconcileRestoredGapRows(fallback, primary);
            return (r != null && (r.inserted() > 0 || r.updated() > 0 || r.conflicts() > 0)) ? r : null;
        } catch (Exception e) {
            log.warn("Could not reconcile restored fallback snapshot into primary: {}", sanitizeMessage(e));
            return null;
        }
    }

    static void repairPostgresSchema(Connection pg, PrimarySchemaRepairer schemaRepairer) {
        try {
            if (schemaRepairer != null) {
                schemaRepairer.repair(pg);
            }
            DatabaseMetaData md = pg.getMetaData();
            repairPgColumn(pg, md, "webauthn_challenges", "request_json", true);
            repairPgColumn(pg, md, "webauthn_credentials", "public_key_cose", false);
        } catch (Exception e) {
            log.debug("PostgreSQL schema repair skipped: {}", sanitizeMessage(e));
        }
    }

    @SuppressWarnings("java:S2077")
    private static void repairPgColumn(Connection pg, DatabaseMetaData md, String table, String col, boolean clearEphemeral) {
        if (table == null || !SQL_IDENTIFIER_PATTERN.matcher(table).matches()
                || col == null || !SQL_IDENTIFIER_PATTERN.matcher(col).matches()) {
            throw new IllegalArgumentException("Invalid SQL identifier for column repair: " + table + "." + col);
        }
        try (ResultSet rs = md.getColumns(pg.getCatalog(), pg.getSchema(), table, col)) {
            if (rs.next()) {
                String typeName = rs.getString("TYPE_NAME");
                if ("oid".equalsIgnoreCase(typeName)) {
                    try (Statement s = pg.createStatement()) {
                        if (clearEphemeral) {
                            s.execute("DELETE FROM \"" + table + "\"");
                        }
                        s.execute("ALTER TABLE \"" + table + "\" ALTER COLUMN \"" + col + "\" TYPE TEXT USING \"" + col + "\"::text");
                        log.info("Migrated PostgreSQL column {}.{} from oid to TEXT", table, col);
                    }
                }
            }
        } catch (Exception e) {
            log.warn("Could not alter PostgreSQL column {}.{}: {}", table, col, sanitizeMessage(e));
        }
    }
}
