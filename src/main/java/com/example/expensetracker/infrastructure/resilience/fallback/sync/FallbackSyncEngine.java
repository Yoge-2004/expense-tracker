package com.example.expensetracker.infrastructure.resilience.fallback.sync;

import com.example.expensetracker.infrastructure.resilience.fallback.schema.FallbackKeyCodec;
import com.example.expensetracker.infrastructure.resilience.fallback.schema.FallbackRowCodec;
import com.example.expensetracker.infrastructure.resilience.fallback.schema.FallbackSchemaManager;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import com.example.expensetracker.infrastructure.resilience.fallback.sync.FallbackBaselineStore.Change;
import com.example.expensetracker.infrastructure.resilience.fallback.sync.FallbackBaselineStore.Conflict;
import com.example.expensetracker.infrastructure.resilience.fallback.sync.FallbackBaselineStore.TableDelta;
import com.example.expensetracker.infrastructure.resilience.fallback.schema.FallbackSchemaManager.Tbl;
import com.example.expensetracker.infrastructure.resilience.sync.SyncResult;
import lombok.extern.slf4j.Slf4j;

import java.sql.Connection;
import java.sql.SQLException;
import java.sql.Savepoint;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

/**
 * Keeps a local fallback database usable and carries its changes back to the primary database.
 * Delegates schema management, baseline tracking, primary writes, and key encoding to
 * {@link FallbackSchemaManager}, {@link FallbackBaselineStore}, {@link FallbackPrimaryWriter},
 * and {@link FallbackKeyCodec}.
 */
@Slf4j
public final class FallbackSyncEngine {

    public static final String BASELINE_TABLE = "fb_baseline";
    public static final String BASELINE_TABLES_TABLE = "fb_baseline_tables";
    public static final String CONFLICT_TABLE = "fb_conflicts";
    /** Ids created in the fallback start this far above the highest id mirrored from the primary. */
    public static final long ID_GAP = 1_000_000L;

    private final FallbackSchemaManager schemaManager;
    private final FallbackBaselineStore baselineStore;
    private final FallbackPrimaryWriter primaryWriter;

    public FallbackSyncEngine() {
        this.schemaManager = new FallbackSchemaManager();
        this.baselineStore = new FallbackBaselineStore(this.schemaManager);
        this.primaryWriter = new FallbackPrimaryWriter();
    }

    FallbackSyncEngine(FallbackSchemaManager schemaManager, FallbackBaselineStore baselineStore) {
        this.schemaManager = Objects.requireNonNull(schemaManager, "schemaManager must not be null");
        this.baselineStore = Objects.requireNonNull(baselineStore, "baselineStore must not be null");
        this.primaryWriter = new FallbackPrimaryWriter();
    }

    /** Creates the bookkeeping tables in the fallback database (idempotent). */
    public void ensureSupportTables(Connection h2) throws SQLException {
        schemaManager.ensureSupportTables(Objects.requireNonNull(h2, "h2 connection must not be null"));
    }

    /** Makes sure the fallback has every table and column the primary has. */
    public void ensureSchema(Connection primary, Connection h2) throws SQLException {
        schemaManager.ensureSchema(
                Objects.requireNonNull(primary, "primary connection must not be null"),
                Objects.requireNonNull(h2, "h2 connection must not be null"));
    }

    /** Restarts every identity column of the fallback {@link #ID_GAP} above its current maximum. */
    public int restartIdentities(Connection h2) throws SQLException {
        return schemaManager.restartIdentities(Objects.requireNonNull(h2, "h2 connection must not be null"));
    }

    /** True when a baseline has been recorded, so changes can be detected. */
    public boolean hasBaseline(Connection h2) throws SQLException {
        return baselineStore.hasBaseline(Objects.requireNonNull(h2, "h2 connection must not be null"));
    }

    /** Forgets the baseline before a snapshot restore. */
    public void clearBaseline(Connection h2) throws SQLException {
        baselineStore.clearBaseline(Objects.requireNonNull(h2, "h2 connection must not be null"));
    }

    /** Records the current state of every fallback table as the point later changes are measured against. */
    public int recordBaseline(Connection h2) throws SQLException {
        return baselineStore.recordBaseline(Objects.requireNonNull(h2, "h2 connection must not be null"));
    }

    /** Number of rows that were created, edited or deleted in the fallback since the baseline. */
    public int pendingChanges(Connection h2) throws SQLException {
        return baselineStore.pendingChanges(Objects.requireNonNull(h2, "h2 connection must not be null"));
    }

    /** Number of merge conflicts the fallback is holding for review. */
    public int conflictCount(Connection h2) throws SQLException {
        return baselineStore.conflictCount(Objects.requireNonNull(h2, "h2 connection must not be null"));
    }

    static String canon(Object v) { return FallbackRowCodec.canon(v); }
    static boolean isSensitiveColumn(String columnName) { return FallbackKeyCodec.isSensitiveColumn(columnName); }
    static Map<String, Object> redactSensitiveValues(Map<String, Object> values) {
        return FallbackKeyCodec.redactSensitiveValues(values);
    }

    /** Reconciles fallback-created ID_GAP rows from a restored snapshot into primary when no baseline existed. */
    public SyncResult reconcileRestoredGapRows(Connection h2, Connection primary) throws SQLException {
        return FallbackRestoredSnapshotReconciler.reconcile(
                Objects.requireNonNull(h2, "h2 connection must not be null"),
                Objects.requireNonNull(primary, "primary connection must not be null"),
                schemaManager, primaryWriter);
    }

    /** Writes every change made in the fallback since the baseline into the primary database, in one transaction. */
    public SyncResult syncBack(Connection h2, Connection primary) throws SQLException {
        Objects.requireNonNull(h2, "h2 connection must not be null");
        Objects.requireNonNull(primary, "primary connection must not be null");
        long startedNanos = System.nanoTime();
        schemaManager.ensureSupportTables(h2);
        if (!baselineStore.hasBaseline(h2)) {
            log.warn("Fallback sync: no baseline recorded; treating the current fallback state as unchanged.");
            baselineStore.recordBaseline(h2);
            return SyncResult.none();
        }
        Map<String, TableDelta> delta = baselineStore.computeDelta(h2);
        if (delta.isEmpty()) {
            return SyncResult.none();
        }

        Map<String, String> primaryNames = new HashMap<>();
        for (String name : schemaManager.tableNames(primary)) {
            primaryNames.put(name.toLowerCase(Locale.ROOT), name);
        }
        Map<String, Tbl> primaryTables = new LinkedHashMap<>();
        Map<String, TableDelta> byPrimary = new LinkedHashMap<>();
        Map<String, TableDelta> syncedDelta = new LinkedHashMap<>();
        for (Map.Entry<String, TableDelta> e : delta.entrySet()) {
            String pgName = primaryNames.get(e.getKey().toLowerCase(Locale.ROOT));
            if (pgName == null) {
                log.warn("Fallback sync: table {} does not exist in the primary database; {} change(s) deferred.",
                        LoggingUtils.sanitize(e.getKey()), e.getValue().size());
                continue;
            }
            primaryTables.put(pgName, schemaManager.loadTable(primary, pgName));
            byPrimary.put(pgName, e.getValue());
            syncedDelta.put(e.getKey(), e.getValue());
        }
        if (syncedDelta.isEmpty()) {
            return SyncResult.none();
        }
        List<String> order = schemaManager.dependencyOrder(primary, byPrimary.keySet());
        return executeSyncTransaction(h2, primary, order, primaryTables, byPrimary, syncedDelta, startedNanos);
    }

    private SyncResult executeSyncTransaction(Connection h2, Connection primary, List<String> order,
                                              Map<String, Tbl> primaryTables, Map<String, TableDelta> byPrimary,
                                              Map<String, TableDelta> syncedDelta, long startedNanos) throws SQLException {
        int inserted = 0, updated = 0, deleted = 0, skipped = 0;
        List<Conflict> conflicts = new ArrayList<>();
        Set<String> tablesWithInserts = new LinkedHashSet<>();

        boolean previous = primary.getAutoCommit();
        primary.setAutoCommit(false);
        Throwable primaryFailure = null;
        try {
            for (String pgName : order) {
                TableDelta d = byPrimary.get(pgName);
                Tbl target = primaryTables.get(pgName);
                for (Change change : d.upserts) {
                    Savepoint sp = primary.setSavepoint();
                    try {
                        int outcome = primaryWriter.upsert(primary, target, change);
                        primary.releaseSavepoint(sp);
                        if (outcome == 1) {
                            inserted++;
                            tablesWithInserts.add(pgName);
                        } else if (outcome == 2) {
                            updated++;
                        } else {
                            skipped++;
                        }
                    } catch (SQLException ex) {
                        primary.rollback(sp);
                        conflicts.add(new Conflict(d.table.name(), change.key, change.isNew ? "INSERT" : "UPDATE",
                                FallbackRowCodec.reason(ex), FallbackRowCodec.json(FallbackKeyCodec.redactSensitiveValues(change.values))));
                    }
                }
            }
            List<String> reversed = new ArrayList<>(order);
            Collections.reverse(reversed);
            for (String pgName : reversed) {
                TableDelta d = byPrimary.get(pgName);
                Tbl target = primaryTables.get(pgName);
                for (String key : d.deletedKeys) {
                    Savepoint sp = primary.setSavepoint();
                    try {
                        int count = primaryWriter.deleteByKey(primary, target, key);
                        primary.releaseSavepoint(sp);
                        if (count > 0) {
                            deleted++;
                        } else {
                            skipped++;
                        }
                    } catch (SQLException ex) {
                        primary.rollback(sp);
                        conflicts.add(new Conflict(d.table.name(), key, "DELETE", FallbackRowCodec.reason(ex), null));
                    }
                }
            }
            if (!tablesWithInserts.isEmpty() && FallbackSchemaManager.isPostgres(primary)) {
                for (String pgName : tablesWithInserts) {
                    primaryWriter.fixSequence(primary, primaryTables.get(pgName));
                }
            }
            primary.commit();
        } catch (SQLException | RuntimeException e) {
            primaryFailure = e;
            try {
                primary.rollback();
            } catch (SQLException rollbackEx) {
                e.addSuppressed(rollbackEx);
            }
            throw e;
        } finally {
            try {
                primary.setAutoCommit(previous);
            } catch (SQLException autoCommitEx) {
                if (primaryFailure != null) {
                    primaryFailure.addSuppressed(autoCommitEx);
                } else {
                    log.warn("Fallback sync: failed to restore primary autoCommit={}: {}",
                            previous, LoggingUtils.sanitize(autoCommitEx.getMessage()));
                }
            }
        }

        baselineStore.advanceBaseline(h2, syncedDelta, conflicts);
        for (Conflict c : conflicts) {
            log.warn("Fallback sync conflict: {} row on table {} was rejected by the primary database ({}); the row is kept in {}.",
                    LoggingUtils.sanitize(c.operation), LoggingUtils.sanitize(c.table),
                    FallbackKeyCodec.sanitizeReasonForLog(c.reason), CONFLICT_TABLE);
        }
        SyncResult result = new SyncResult(inserted, updated, deleted, skipped, conflicts.size(),
                (System.nanoTime() - startedNanos) / 1_000_000);
        log.info("Fallback sync finished: {} inserted, {} updated, {} deleted, {} already present, {} conflicts in {} ms.",
                inserted, updated, deleted, skipped, conflicts.size(), result.millis());
        return result;
    }
}
