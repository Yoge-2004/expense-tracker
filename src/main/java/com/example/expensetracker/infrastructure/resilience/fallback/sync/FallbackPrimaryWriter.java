package com.example.expensetracker.infrastructure.resilience.fallback.sync;


import com.example.expensetracker.infrastructure.resilience.fallback.schema.FallbackKeyCodec;
import com.example.expensetracker.infrastructure.resilience.fallback.schema.FallbackRowCodec;
import com.example.expensetracker.infrastructure.resilience.fallback.schema.FallbackSchemaManager;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import com.example.expensetracker.infrastructure.resilience.fallback.sync.FallbackBaselineStore.Change;
import com.example.expensetracker.infrastructure.resilience.fallback.schema.FallbackSchemaManager.Col;
import com.example.expensetracker.infrastructure.resilience.fallback.schema.FallbackSchemaManager.Tbl;
import lombok.extern.slf4j.Slf4j;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Savepoint;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * Applies row-level upserts, deletes, and PostgreSQL sequence advances against the
 * primary database during {@link FallbackSyncEngine#syncBack(Connection, Connection)}.
 */
@SuppressWarnings("java:S2077") // Dynamic SQL uses strictly validated identifiers via FallbackSchemaManager.q
@Slf4j
public final class FallbackPrimaryWriter {

    /** Returns 1 when a row was inserted, 2 when it was updated, 0 when it was already present. */
    public int upsert(Connection primary, Tbl target, Change change) throws SQLException {
        List<Col> pkCols = resolvePkCols(target);
        boolean exists;
        try (PreparedStatement ps = primary.prepareStatement("SELECT 1 FROM "
                + FallbackSchemaManager.q(target.name()) + " WHERE " + whereClause(pkCols))) {
            int i = 1;
            for (Col c : pkCols) {
                FallbackKeyCodec.bind(ps, i++, c, change.values.get(c.lower()));
            }
            try (ResultSet rs = ps.executeQuery()) {
                exists = rs.next();
            }
        }
        if (exists && change.isNew) {
            if (sameRowInPrimary(primary, target, pkCols, change)) {
                return 0;
            }
            throw new SQLException("primary key already used by a different row in the primary database", "23505");
        }
        if (exists) {
            return updateExisting(primary, target, pkCols, change);
        }
        return insertNew(primary, target, change);
    }

   private  int updateExisting(Connection primary, Tbl target, List<Col> pkCols, Change change) throws SQLException {
        Set<String> pkLower = new HashSet<>(pkCols.size());
        for (Col pk : pkCols) {
            pkLower.add(pk.lower());
        }
        List<Col> sets = new ArrayList<>();
        for (Col c : target.cols()) {
            if (!pkLower.contains(c.lower()) && change.values.containsKey(c.lower())) {
                sets.add(c);
            }
        }
        if (sets.isEmpty()) {
            return 0;
        }
        List<String> assignments = sets.stream()
                .map(c -> FallbackSchemaManager.q(c.name()) + " = ?")
                .toList();
        try (PreparedStatement ps = primary.prepareStatement("UPDATE " + FallbackSchemaManager.q(target.name()) + " SET "
                + String.join(", ", assignments) + " WHERE " + whereClause(pkCols))) {
            int i = 1;
            for (Col c : sets) {
                FallbackKeyCodec.bind(ps, i++, c, change.values.get(c.lower()));
            }
            for (Col c : pkCols) {
                FallbackKeyCodec.bind(ps, i++, c, change.values.get(c.lower()));
            }
            ps.executeUpdate();
        }
        return 2;
    }

   private  int insertNew(Connection primary, Tbl target, Change change) throws SQLException {
        List<Col> cols = new ArrayList<>();
        for (Col c : target.cols()) {
            if (change.values.containsKey(c.lower())) {
                cols.add(c);
            }
        }
        if (cols.isEmpty()) {
            throw new SQLException("no matching columns to insert into primary table: " + target.name());
        }
        List<String> names = new ArrayList<>(cols.size());
        List<String> marks = new ArrayList<>(cols.size());
        for (Col c : cols) {
            names.add(FallbackSchemaManager.q(c.name()));
            marks.add("?");
        }
        try (PreparedStatement ps = primary.prepareStatement("INSERT INTO " + FallbackSchemaManager.q(target.name()) + " ("
                + String.join(", ", names) + ") VALUES (" + String.join(", ", marks) + ")")) {
            int i = 1;
            for (Col c : cols) {
                FallbackKeyCodec.bind(ps, i++, c, change.values.get(c.lower()));
            }
            ps.executeUpdate();
        }
        return 1;
    }

   private  boolean sameRowInPrimary(Connection primary, Tbl target, List<Col> pkCols, Change change) throws SQLException {
        List<String> projection = target.cols().stream()
                .map(c -> FallbackSchemaManager.q(c.name()))
                .toList();
        if (projection.isEmpty()) {
            return false;
        }
        try (PreparedStatement ps = primary.prepareStatement("SELECT " + String.join(", ", projection)
                + " FROM " + FallbackSchemaManager.q(target.name()) + " WHERE " + whereClause(pkCols))) {
            int i = 1;
            for (Col c : pkCols) {
                FallbackKeyCodec.bind(ps, i++, c, change.values.get(c.lower()));
            }
            try (ResultSet rs = ps.executeQuery()) {
                if (!rs.next()) {
                    return false;
                }
                Map<String, Object> existing = FallbackRowCodec.readRow(rs, target);
                for (Map.Entry<String, Object> e : change.values.entrySet()) {
                    if (existing.containsKey(e.getKey())
                            && !FallbackRowCodec.canon(existing.get(e.getKey())).equals(FallbackRowCodec.canon(e.getValue()))) {
                        return false;
                    }
                }
                return true;
            }
        }
    }

   public  int deleteByKey(Connection primary, Tbl target, String key) throws SQLException {
        if (key == null || key.startsWith("k:")) {
            log.warn("Fallback sync: cannot delete a row of {} whose key is too long to reconstruct.",
                    LoggingUtils.sanitize(target.name()));
            return 0;
        }
        List<Col> pkCols = resolvePkCols(target);
        Object[] typedValues = FallbackKeyCodec.tryParseKeyParts(pkCols, key);
        if (typedValues != null) {
            try (PreparedStatement ps = primary.prepareStatement("DELETE FROM "
                    + FallbackSchemaManager.q(target.name()) + " WHERE " + whereClause(pkCols))) {
                for (int i = 0; i < pkCols.size(); i++) {
                    FallbackKeyCodec.bind(ps, i + 1, pkCols.get(i), typedValues[i]);
                }
                return ps.executeUpdate();
            }
        }
        List<String> parts = new ArrayList<>(pkCols.size());
        for (Col c : pkCols) {
            parts.add("CAST(" + FallbackSchemaManager.q(c.name()) + " AS VARCHAR(1000))");
        }
        String expression = String.join(" || CHR(31) || ", parts);
        try (PreparedStatement ps = primary.prepareStatement("DELETE FROM "
                + FallbackSchemaManager.q(target.name()) + " WHERE " + expression + " = ?")) {
            ps.setString(1, key);
            return ps.executeUpdate();
        }
    }

   public  void fixSequence(Connection primary, Tbl t) {
        if (t.pk().size() != 1 || !FallbackSchemaManager.isAuto(t, t.pk().getFirst())) {
            return;
        }
        Col c = t.col(t.pk().getFirst().toLowerCase(Locale.ROOT));
        if (c == null) {
            return;
        }
        String column = c.name();
        try {
            Savepoint sp = primary.setSavepoint();
            try (PreparedStatement ps = primary.prepareStatement("SELECT setval(pg_get_serial_sequence(?, ?), "
                    + "(SELECT COALESCE(MAX(" + FallbackSchemaManager.q(column) + "), 1) FROM "
                    + FallbackSchemaManager.q(t.name()) + "))")) {
                ps.setString(1, FallbackSchemaManager.q(t.name()));
                ps.setString(2, column);
                ps.execute();
                primary.releaseSavepoint(sp);
            } catch (SQLException e) {
                primary.rollback(sp);
                log.warn("Fallback sync: savepoint query failed to advance id sequence of {}: {}",
                        LoggingUtils.sanitize(t.name()), LoggingUtils.sanitize(e.getMessage()));
            }
        } catch (SQLException e) {
            log.warn("Fallback sync: savepoint setup failed for id sequence of {}: {}",
                    LoggingUtils.sanitize(t.name()), LoggingUtils.sanitize(e.getMessage()));
        }
    }

   private  static List<Col> resolvePkCols(Tbl target) throws SQLException {
        if (target.pk().isEmpty()) {
            throw new SQLException("primary table has no primary key columns: " + target.name());
        }
        List<Col> pkCols = new ArrayList<>(target.pk().size());
        for (String p : target.pk()) {
            Col col = target.col(p.toLowerCase(Locale.ROOT));
            if (col == null) {
                throw new SQLException("primary key column '" + p + "' not found on table: " + target.name());
            }
            pkCols.add(col);
        }
        return pkCols;
    }

   private  static String whereClause(List<Col> pkCols) {
        return String.join(" AND ", pkCols.stream().map(c -> FallbackSchemaManager.q(c.name()) + " = ?").toList());
    }
}
