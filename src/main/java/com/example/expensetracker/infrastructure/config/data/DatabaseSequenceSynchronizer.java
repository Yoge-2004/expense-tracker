package com.example.expensetracker.infrastructure.config.data;

import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import java.sql.Connection;
import java.sql.DatabaseMetaData;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.sql.Types;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;
import lombok.extern.slf4j.Slf4j;

/**
 * Synchronizes H2 and PostgreSQL numeric identity sequences after startup migrations or restores
 * (SRP extraction from {@link DatabaseMigrationConfig}).
 */
@Slf4j
@SuppressWarnings("java:S2077") // Table names are strictly validated against SAFE_IDENTIFIER before DDL/sequence SQL
final class DatabaseSequenceSynchronizer {

    @FunctionalInterface
    interface IsolationRunner {
        void runIsolated(Connection conn, String label, boolean warnOnError, DatabaseMigrationConfig.SqlAction action);
    }

    private DatabaseSequenceSynchronizer() {}

    static void syncIdentitySequences(Connection conn, Pattern safeIdentifier, IsolationRunner runner) {
        String product = resolveDatabaseProduct(conn);
        boolean isH2 = product.contains("h2");
        boolean isPostgres = product.contains("postgres");
        if (!isH2 && !isPostgres) {
            return;
        }
        List<String> tables = discoverNumericIdTables(conn, safeIdentifier, isH2);
        for (String table : tables) {
            runner.runIsolated(conn, "sequence sync for " + table, false, () -> {
                if (isH2) {
                    syncH2Sequence(conn, table);
                } else {
                    syncPostgresSequence(conn, table);
                }
            });
        }
    }

    private static void syncH2Sequence(Connection conn, String table) throws SQLException {
        long nextId = 1L;
        try (Statement s = conn.createStatement();
             ResultSet rs = s.executeQuery("SELECT COALESCE(MAX(id), 0) + 1 FROM " + table)) {
            if (rs.next()) {
                nextId = Math.max(1L, rs.getLong(1));
            }
        }
        try (Statement s = conn.createStatement()) {
            s.execute("ALTER TABLE " + table + " ALTER COLUMN id RESTART WITH " + nextId);
        }
    }

    private static void syncPostgresSequence(Connection conn, String table) throws SQLException {
        Long maxId = null;
        try (Statement s = conn.createStatement();
             ResultSet rs = s.executeQuery("SELECT MAX(id) FROM " + table)) {
            if (rs.next()) {
                long value = rs.getLong(1);
                if (!rs.wasNull()) {
                    maxId = value;
                }
            }
        }
        try (PreparedStatement ps = conn.prepareStatement("SELECT setval(pg_get_serial_sequence(?, 'id'), ?, ?)")) {
            ps.setString(1, table);
            ps.setLong(2, maxId == null ? 1L : Math.max(1L, maxId));
            ps.setBoolean(3, maxId != null);
            ps.execute();
        }
    }

    private static List<String> discoverNumericIdTables(
            Connection conn, Pattern safeIdentifier, boolean requireAutoIncrement) {
        List<String> tables = new ArrayList<>();
        try {
            DatabaseMetaData md = conn.getMetaData();
            String catalog = conn.getCatalog();
            String schema = conn.getSchema();
            try (ResultSet rs = md.getTables(catalog, schema, "%", new String[]{"TABLE"})) {
                while (rs.next()) {
                    String name = rs.getString("TABLE_NAME");
                    if (name == null || !safeIdentifier.matcher(name).matches()) {
                        continue;
                    }
                    String lower = name.toLowerCase(Locale.ROOT);
                    if (lower.startsWith("flyway") || lower.startsWith("pg_")
                            || lower.startsWith("sql_") || lower.startsWith("fb_")) {
                        continue;
                    }
                    if (hasNumericIdColumn(md, catalog, schema, name, requireAutoIncrement)) {
                        tables.add(lower);
                    }
                }
            }
        } catch (SQLException e) {
            log.debug("Failed to discover tables for sequence sync: {}", LoggingUtils.sanitize(e.getMessage()));
        }
        tables.sort(String.CASE_INSENSITIVE_ORDER);
        return tables;
    }

    private static boolean hasNumericIdColumn(
            DatabaseMetaData md, String catalog, String schema, String tableName, boolean requireAutoIncrement) {
        try (ResultSet cols = md.getColumns(catalog, schema, tableName, "%")) {
            while (cols.next()) {
                String colName = cols.getString("COLUMN_NAME");
                if (!"id".equalsIgnoreCase(colName)) {
                    continue;
                }
                int dataType = cols.getInt("DATA_TYPE");
                boolean numeric = dataType == Types.BIGINT || dataType == Types.INTEGER || dataType == Types.SMALLINT;
                if (!numeric) {
                    return false;
                }
                if (requireAutoIncrement) {
                    String autoInc = cols.getString("IS_AUTOINCREMENT");
                    return "YES".equalsIgnoreCase(autoInc);
                }
                return true;
            }
        } catch (SQLException _) {
            return false;
        }
        return false;
    }

    private static String resolveDatabaseProduct(Connection conn) {
        try {
            DatabaseMetaData md = conn.getMetaData();
            String raw = md == null ? null : md.getDatabaseProductName();
            return raw == null ? "" : raw.toLowerCase(Locale.ROOT);
        } catch (Exception _) {
            return "";
        }
    }
}
