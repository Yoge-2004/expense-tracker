package com.example.expensetracker.infrastructure.resilience.fallback.sync;


import com.example.expensetracker.infrastructure.resilience.fallback.schema.FallbackRowCodec;
import com.example.expensetracker.infrastructure.resilience.fallback.schema.FallbackSchemaManager;
import com.example.expensetracker.infrastructure.resilience.fallback.sync.FallbackBaselineStore.Change;
import com.example.expensetracker.infrastructure.resilience.fallback.sync.FallbackBaselineStore.Conflict;
import com.example.expensetracker.infrastructure.resilience.fallback.sync.FallbackBaselineStore.TableDelta;
import com.example.expensetracker.infrastructure.resilience.fallback.schema.FallbackSchemaManager.Tbl;
import lombok.extern.slf4j.Slf4j;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.List;
import java.util.Map;

/**
 * Package-private transactional JDBC writer for fallback baseline snapshots, incremental baseline
 * advances, and conflict journal entries.
 */
@SuppressWarnings("java:S2077") // Table/column identifiers are validated via FallbackSchemaManager.q
@Slf4j
final class FallbackBaselineWriter {

    private static final int BATCH = 200;
    private static final int MAX_KEY_OR_REASON_LEN = 1000;
    private static final int MAX_ROW_JSON_LEN = 100_000;

    private FallbackBaselineWriter() {
    }

    static int recordBaseline(Connection h2, FallbackSchemaManager schemaManager) throws SQLException {
        schemaManager.ensureSupportTables(h2);
        boolean previous = h2.getAutoCommit();
        h2.setAutoCommit(false);
        int rows = 0;
        try {
            try (Statement s = h2.createStatement()) {
                s.execute("DELETE FROM " + FallbackSchemaManager.q(FallbackSyncEngine.BASELINE_TABLE));
                s.execute("DELETE FROM " + FallbackSchemaManager.q(FallbackSyncEngine.BASELINE_TABLES_TABLE));
            }
            try (PreparedStatement tables = h2.prepareStatement("INSERT INTO "
                    + FallbackSchemaManager.q(FallbackSyncEngine.BASELINE_TABLES_TABLE)
                    + " (\"table_name\", \"hashed_columns\") VALUES (?, ?)");
                 PreparedStatement insert = h2.prepareStatement("INSERT INTO "
                         + FallbackSchemaManager.q(FallbackSyncEngine.BASELINE_TABLE)
                         + " (\"table_name\", \"row_key\", \"row_hash\") VALUES (?, ?, ?)")) {
                for (String name : schemaManager.tableNames(h2)) {
                    Tbl t = schemaManager.loadTable(h2, name);
                    if (t.pk().isEmpty()) {
                        log.warn("Fallback sync: table {} has no primary key and is not synchronised.", name);
                        continue;
                    }
                    List<String> hashed = FallbackRowCodec.hashedColumns(t);
                    tables.setString(1, name);
                    tables.setString(2, String.join(",", hashed));
                    tables.addBatch();
                    int pending = 0;
                    try (Statement s = h2.createStatement();
                         ResultSet rs = s.executeQuery("SELECT * FROM " + FallbackSchemaManager.q(name))) {
                        while (rs.next()) {
                            Map<String, Object> values = FallbackRowCodec.readRow(rs, t);
                            insert.setString(1, name);
                            insert.setString(2, FallbackRowCodec.rowKey(t, values));
                            insert.setString(3, FallbackRowCodec.rowHash(hashed, values));
                            insert.addBatch();
                            rows++;
                            if (++pending % BATCH == 0) {
                                insert.executeBatch();
                            }
                        }
                    }
                    insert.executeBatch();
                }
                tables.executeBatch();
            }
            h2.commit();
        } catch (SQLException | RuntimeException e) {
            rollbackSafely(h2, e);
            throw e;
        } finally {
            h2.setAutoCommit(previous);
        }
        return rows;
    }

    static void advanceBaseline(Connection h2, Map<String, TableDelta> delta, List<Conflict> conflicts)
            throws SQLException {
        boolean previous = h2.getAutoCommit();
        h2.setAutoCommit(false);
        try {
            applyBaselineChanges(h2, delta);
            if (conflicts != null && !conflicts.isEmpty()) {
                recordConflicts(h2, conflicts);
            }
            h2.commit();
        } catch (SQLException | RuntimeException e) {
            rollbackSafely(h2, e);
            throw e;
        } finally {
            h2.setAutoCommit(previous);
        }
    }

    private static void applyBaselineChanges(Connection h2, Map<String, TableDelta> delta) throws SQLException {
        try (PreparedStatement merge = h2.prepareStatement("MERGE INTO "
                + FallbackSchemaManager.q(FallbackSyncEngine.BASELINE_TABLE)
                + " (\"table_name\", \"row_key\", \"row_hash\") KEY (\"table_name\", \"row_key\") VALUES (?, ?, ?)");
             PreparedStatement remove = h2.prepareStatement("DELETE FROM "
                     + FallbackSchemaManager.q(FallbackSyncEngine.BASELINE_TABLE)
                     + " WHERE \"table_name\" = ? AND \"row_key\" = ?")) {
            int pendingMerge = 0;
            int pendingRemove = 0;
            for (Map.Entry<String, TableDelta> e : delta.entrySet()) {
                for (Change c : e.getValue().upserts) {
                    merge.setString(1, e.getKey());
                    merge.setString(2, c.key);
                    merge.setString(3, c.hash);
                    merge.addBatch();
                    if (++pendingMerge % BATCH == 0) {
                        merge.executeBatch();
                    }
                }
                for (String key : e.getValue().deletedKeys) {
                    remove.setString(1, e.getKey());
                    remove.setString(2, key);
                    remove.addBatch();
                    if (++pendingRemove % BATCH == 0) {
                        remove.executeBatch();
                    }
                }
            }
            if (pendingMerge % BATCH != 0) {
                merge.executeBatch();
            }
            if (pendingRemove % BATCH != 0) {
                remove.executeBatch();
            }
        }
    }

    private static void recordConflicts(Connection h2, List<Conflict> conflicts) throws SQLException {
        try (PreparedStatement ps = h2.prepareStatement("INSERT INTO "
                + FallbackSchemaManager.q(FallbackSyncEngine.CONFLICT_TABLE)
                + " (\"table_name\", \"row_key\", \"operation\", \"reason\", \"row_json\", \"recorded_at\")"
                + " VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)")) {
            int pendingConflicts = 0;
            for (Conflict c : conflicts) {
                ps.setString(1, c.table);
                ps.setString(2, clip(c.key, MAX_KEY_OR_REASON_LEN));
                ps.setString(3, c.operation);
                ps.setString(4, clip(c.reason, MAX_KEY_OR_REASON_LEN));
                ps.setString(5, clip(c.rowJson, MAX_ROW_JSON_LEN));
                ps.addBatch();
                if (++pendingConflicts % BATCH == 0) {
                    ps.executeBatch();
                }
            }
            if (pendingConflicts % BATCH != 0) {
                ps.executeBatch();
            }
        }
    }

    private static String clip(String value, int maxLen) {
        if (value == null) {
            return null;
        }
        return value.length() > maxLen ? value.substring(0, maxLen) : value;
    }

    private static void rollbackSafely(Connection h2, Throwable primary) {
        try {
            h2.rollback();
        } catch (SQLException rollbackEx) {
            primary.addSuppressed(rollbackEx);
        }
    }
}
