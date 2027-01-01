package com.example.expensetracker.infrastructure.resilience.fallback.sync;

import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import com.example.expensetracker.infrastructure.resilience.fallback.schema.FallbackKeyCodec;
import com.example.expensetracker.infrastructure.resilience.fallback.schema.FallbackRowCodec;
import com.example.expensetracker.infrastructure.resilience.fallback.schema.FallbackSchemaManager;
import com.example.expensetracker.infrastructure.resilience.fallback.schema.FallbackSchemaManager.Col;
import com.example.expensetracker.infrastructure.resilience.fallback.schema.FallbackSchemaManager.Tbl;
import com.example.expensetracker.infrastructure.resilience.fallback.sync.FallbackBaselineStore.Change;
import com.example.expensetracker.infrastructure.resilience.fallback.sync.FallbackBaselineStore.Conflict;
import com.example.expensetracker.infrastructure.resilience.sync.SyncResult;
import lombok.extern.slf4j.Slf4j;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Savepoint;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * Reconciles fallback-created rows (identified by the {@link FallbackSyncEngine#ID_GAP} identity
 * jump above the primary database's current max ID) back into the primary database when a fresh
 * container restores an encrypted Hugging Face snapshot without a local {@code fb_baseline}.
 */
@SuppressWarnings("java:S2077") // Identifiers are validated via FallbackSchemaManager.q
@Slf4j
final class FallbackRestoredSnapshotReconciler {

    private static final long MIN_GAP_THRESHOLD = FallbackSyncEngine.ID_GAP / 2L;

    private FallbackRestoredSnapshotReconciler() {
    }

    static SyncResult reconcile(
            Connection h2,
            Connection primary,
            FallbackSchemaManager schemaManager,
            FallbackPrimaryWriter primaryWriter) throws SQLException {
        long startedNanos = System.nanoTime();
        schemaManager.ensureSupportTables(h2);

        Map<String, String> primaryNames = new HashMap<>();
        for (String name : schemaManager.tableNames(primary)) {
            primaryNames.put(name.toLowerCase(Locale.ROOT), name);
        }

        Map<String, Tbl> primaryTables = new LinkedHashMap<>();
        Map<String, List<Change>> gapChangesByPrimary = new LinkedHashMap<>();

        for (String h2Name : schemaManager.tableNames(h2)) {
            String pgName = primaryNames.get(h2Name.toLowerCase(Locale.ROOT));
            if (pgName == null) {
                continue;
            }
            Tbl pgTable = schemaManager.loadTable(primary, pgName);
            if (pgTable.pk().size() != 1 || !FallbackSchemaManager.isAuto(pgTable, pgTable.pk().getFirst())) {
                continue;
            }
            Tbl h2Table = schemaManager.loadTable(h2, h2Name);
            Col h2Pk = h2Table.col(pgTable.pk().getFirst().toLowerCase(Locale.ROOT));
            Col pgPk = pgTable.col(pgTable.pk().getFirst().toLowerCase(Locale.ROOT));
            if (h2Pk == null || pgPk == null) {
                continue;
            }
            long primaryMax = maxId(primary, pgTable.name(), pgPk.name());
            long threshold = primaryMax > Long.MAX_VALUE - MIN_GAP_THRESHOLD
                    ? Long.MAX_VALUE
                    : primaryMax + MIN_GAP_THRESHOLD;
            List<Change> gapRows = loadGapRows(h2, h2Table, h2Pk, threshold);
            if (!gapRows.isEmpty()) {
                primaryTables.put(pgName, pgTable);
                gapChangesByPrimary.put(pgName, gapRows);
            }
        }

        if (gapChangesByPrimary.isEmpty()) {
            return SyncResult.none();
        }

        List<String> order = schemaManager.dependencyOrder(primary, gapChangesByPrimary.keySet());
        return applyGapRows(h2, primary, order, primaryTables, gapChangesByPrimary, primaryWriter, startedNanos);
    }

    private static long maxId(Connection conn, String table, String pkCol) throws SQLException {
        try (Statement s = conn.createStatement();
             ResultSet rs = s.executeQuery("SELECT COALESCE(MAX(" + FallbackSchemaManager.q(pkCol)
                     + "), 0) FROM " + FallbackSchemaManager.q(table))) {
            return rs.next() ? rs.getLong(1) : 0L;
        }
    }

    private static List<Change> loadGapRows(Connection h2, Tbl h2Table, Col pkCol, long threshold)
            throws SQLException {
        List<Change> rows = new ArrayList<>();
        List<String> hashed = FallbackRowCodec.hashedColumns(h2Table);
        String sql = "SELECT * FROM " + FallbackSchemaManager.q(h2Table.name())
                + " WHERE " + FallbackSchemaManager.q(pkCol.name()) + " >= ?";
        try (PreparedStatement ps = h2.prepareStatement(sql)) {
            ps.setLong(1, threshold);
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    Map<String, Object> values = FallbackRowCodec.readRow(rs, h2Table);
                    String key = FallbackRowCodec.rowKey(h2Table, values);
                    String hash = FallbackRowCodec.rowHash(hashed, values);
                    rows.add(new Change(key, hash, true, values));
                }
            }
        }
        return rows;
    }

    private static SyncResult applyGapRows(
            Connection h2,
            Connection primary,
            List<String> order,
            Map<String, Tbl> primaryTables,
            Map<String, List<Change>> gapChangesByPrimary,
            FallbackPrimaryWriter primaryWriter,
            long startedNanos) throws SQLException {
        int inserted = 0, updated = 0, skipped = 0;
        List<Conflict> conflicts = new ArrayList<>();
        Set<String> tablesWithInserts = new LinkedHashSet<>();

        boolean previous = primary.getAutoCommit();
        primary.setAutoCommit(false);
        Throwable primaryFailure = null;
        try {
            for (String pgName : order) {
                Tbl target = primaryTables.get(pgName);
                for (Change change : gapChangesByPrimary.get(pgName)) {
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
                        conflicts.add(new Conflict(pgName, change.key, "INSERT",
                                FallbackRowCodec.reason(ex),
                                FallbackRowCodec.json(FallbackKeyCodec.redactSensitiveValues(change.values))));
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
                    log.warn("Restored snapshot reconciliation: failed to restore primary autoCommit={}: {}",
                            previous, LoggingUtils.sanitize(autoCommitEx.getMessage()));
                }
            }
        }

        if (!conflicts.isEmpty()) {
            FallbackBaselineWriter.advanceBaseline(h2, Map.of(), conflicts);
            for (Conflict c : conflicts) {
                log.warn("Restored snapshot reconciliation conflict on {}: {} (kept in {}).",
                        LoggingUtils.sanitize(c.table),
                        FallbackKeyCodec.sanitizeReasonForLog(c.reason),
                        FallbackSyncEngine.CONFLICT_TABLE);
            }
        }

        SyncResult result = new SyncResult(inserted, updated, 0, skipped, conflicts.size(),
                (System.nanoTime() - startedNanos) / 1_000_000);
        log.info("Restored snapshot reconciliation merged {} fallback-gap row(s) into primary ({} already present, {} conflicts) in {} ms.",
                inserted, skipped, conflicts.size(), result.millis());
        return result;
    }
}
