package com.example.expensetracker.infrastructure.resilience.fallback.sync;


import com.example.expensetracker.infrastructure.resilience.fallback.schema.FallbackRowCodec;
import com.example.expensetracker.infrastructure.resilience.fallback.schema.FallbackSchemaManager;
import com.example.expensetracker.infrastructure.resilience.fallback.schema.FallbackSchemaManager.Tbl;
import lombok.extern.slf4j.Slf4j;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

/**
 * Manages the fallback database's baseline hashes, delta detection, and conflict bookkeeping.
 */
@SuppressWarnings("java:S2077") // Table/column identifiers are validated via FallbackSchemaManager.q
@Slf4j
final class FallbackBaselineStore {

    private final FallbackSchemaManager schemaManager;

    FallbackBaselineStore(FallbackSchemaManager schemaManager) {
        this.schemaManager = Objects.requireNonNull(schemaManager, "schemaManager must not be null");
    }

    static final class Change {
        final String key;
        final String hash;
        final boolean isNew;
        final Map<String, Object> values;

        Change(String key, String hash, boolean isNew, Map<String, Object> values) {
            this.key = key;
            this.hash = hash;
            this.isNew = isNew;
            this.values = values;
        }
    }

    static final class TableDelta {
        final Tbl table;
        final List<Change> upserts = new ArrayList<>();
        final List<String> deletedKeys = new ArrayList<>();

        TableDelta(Tbl table) {
            this.table = table;
        }

        int size() {
            return upserts.size() + deletedKeys.size();
        }
    }

    static final class Conflict {
        final String table;
        final String key;
        final String operation;
        final String reason;
        final String rowJson;

        Conflict(String table, String key, String operation, String reason, String rowJson) {
            this.table = table;
            this.key = key;
            this.operation = operation;
            this.reason = reason;
            this.rowJson = rowJson;
        }
    }

    boolean hasBaseline(Connection h2) throws SQLException {
        schemaManager.ensureSupportTables(h2);
        try (Statement s = h2.createStatement();
             ResultSet rs = s.executeQuery("SELECT COUNT(*) FROM "
                     + FallbackSchemaManager.q(FallbackSyncEngine.BASELINE_TABLES_TABLE))) {
            return rs.next() && rs.getLong(1) > 0;
        }
    }

    void clearBaseline(Connection h2) throws SQLException {
        schemaManager.ensureSupportTables(h2);
        try (Statement s = h2.createStatement()) {
            s.execute("DELETE FROM " + FallbackSchemaManager.q(FallbackSyncEngine.BASELINE_TABLE));
            s.execute("DELETE FROM " + FallbackSchemaManager.q(FallbackSyncEngine.BASELINE_TABLES_TABLE));
        }
        if (!h2.getAutoCommit()) {
            h2.commit();
        }
    }

    int recordBaseline(Connection h2) throws SQLException {
        return FallbackBaselineWriter.recordBaseline(h2, schemaManager);
    }

    int pendingChanges(Connection h2) throws SQLException {
        if (!hasBaseline(h2)) {
            return 0;
        }
        int total = 0;
        for (TableDelta d : computeDelta(h2).values()) {
            total += d.size();
        }
        return total;
    }

    Map<String, TableDelta> computeDelta(Connection h2) throws SQLException {
        Map<String, TableDelta> deltas = new LinkedHashMap<>();
        Map<String, List<String>> baselineColumns = loadBaselineColumns(h2);
        for (String name : schemaManager.tableNames(h2)) {
            Tbl t = schemaManager.loadTable(h2, name);
            if (t.pk().isEmpty()) {
                continue;
            }
            List<String> hashed = baselineColumns.get(name);
            if (hashed == null) {
                hashed = FallbackRowCodec.hashedColumns(t);
            }
            Map<String, String> baseline = loadTableBaseline(h2, name);
            TableDelta delta = diffTable(h2, name, t, hashed, baseline);
            if (delta.size() > 0) {
                deltas.put(name, delta);
            }
        }
        return deltas;
    }

    void advanceBaseline(Connection h2, Map<String, TableDelta> delta, List<Conflict> conflicts) throws SQLException {
        FallbackBaselineWriter.advanceBaseline(h2, delta, conflicts);
    }

    int conflictCount(Connection h2) throws SQLException {
        schemaManager.ensureSupportTables(h2);
        try (Statement s = h2.createStatement();
             ResultSet rs = s.executeQuery("SELECT COUNT(*) FROM "
                     + FallbackSchemaManager.q(FallbackSyncEngine.CONFLICT_TABLE))) {
            return rs.next() ? rs.getInt(1) : 0;
        }
    }

    private static Map<String, List<String>> loadBaselineColumns(Connection h2) throws SQLException {
        Map<String, List<String>> baselineColumns = new HashMap<>();
        try (Statement s = h2.createStatement();
             ResultSet rs = s.executeQuery("SELECT \"table_name\", \"hashed_columns\" FROM "
                     + FallbackSchemaManager.q(FallbackSyncEngine.BASELINE_TABLES_TABLE))) {
            while (rs.next()) {
                String cols = rs.getString(2);
                baselineColumns.put(rs.getString(1),
                        (cols == null || cols.isEmpty()) ? List.of() : List.of(cols.split(",")));
            }
        }
        return baselineColumns;
    }

    private static Map<String, String> loadTableBaseline(Connection h2, String tableName) throws SQLException {
        Map<String, String> baseline = new HashMap<>();
        try (PreparedStatement ps = h2.prepareStatement("SELECT \"row_key\", \"row_hash\" FROM "
                + FallbackSchemaManager.q(FallbackSyncEngine.BASELINE_TABLE) + " WHERE \"table_name\" = ?")) {
            ps.setString(1, tableName);
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    baseline.put(rs.getString(1), rs.getString(2));
                }
            }
        }
        return baseline;
    }

    private static TableDelta diffTable(
            Connection h2,
            String tableName,
            Tbl table,
            List<String> hashed,
            Map<String, String> baseline) throws SQLException {
        TableDelta delta = new TableDelta(table);
        Set<String> seen = new HashSet<>();
        try (Statement s = h2.createStatement();
             ResultSet rs = s.executeQuery("SELECT * FROM " + FallbackSchemaManager.q(tableName))) {
            while (rs.next()) {
                Map<String, Object> values = FallbackRowCodec.readRow(rs, table);
                String key = FallbackRowCodec.rowKey(table, values);
                String hash = FallbackRowCodec.rowHash(hashed, values);
                seen.add(key);
                String before = baseline.get(key);
                if (before == null) {
                    delta.upserts.add(new Change(key, hash, true, values));
                } else if (!before.equals(hash)) {
                    delta.upserts.add(new Change(key, hash, false, values));
                }
            }
        }
        for (String key : baseline.keySet()) {
            if (!seen.contains(key)) {
                delta.deletedKeys.add(key);
            }
        }
        return delta;
    }
}
