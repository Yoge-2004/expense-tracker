package com.example.expensetracker.infrastructure.resilience.snapshot;

import java.io.IOException;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.sql.Connection;
import java.sql.DatabaseMetaData;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.sql.Timestamp;
import java.sql.Types;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * JDBC schema introspection, DDL generation, temporal value normalization, and file utilities
 * shared by {@link DatabaseSnapshotServiceImpl}.
 */
final class SnapshotJdbcSchemaSupport {

    private static final String COLUMN_NAME = "COLUMN_NAME";
    private static final Pattern SAFE_SQL_IDENTIFIER = Pattern.compile("^[a-zA-Z0-9_]+$");

    private SnapshotJdbcSchemaSupport() {
    }

    record Column(String name, int jdbcType, boolean pk) {}

    record TargetColumn(String name, int jdbcType, boolean nullable, String columnDef) {}

    static boolean isExcludedTable(String tableName) {
        if (tableName == null || tableName.isBlank()) {
            return true;
        }
        String lower = tableName.toLowerCase(Locale.ROOT);
        return lower.startsWith("flyway")
                || lower.startsWith("pg_")
                || lower.startsWith("sql_")
                || lower.startsWith("fb_");
    }

    static String q(String identifier) {
        if (identifier == null || !SAFE_SQL_IDENTIFIER.matcher(identifier).matches()) {
            throw new IllegalArgumentException("Invalid SQL identifier: " + identifier);
        }
        return "\"" + identifier + "\"";
    }

    static List<String> tableNames(Connection conn) throws SQLException {
        List<String> tables = new ArrayList<>();
        DatabaseMetaData md = conn.getMetaData();
        String currentSchema = conn.getSchema();
        try (ResultSet rs = md.getTables(conn.getCatalog(), currentSchema, "%", new String[]{"TABLE"})) {
            while (rs.next()) {
                String schem = rs.getString("TABLE_SCHEM");
                if (schem != null && !schem.equalsIgnoreCase("PUBLIC")
                        && (currentSchema != null && !schem.equalsIgnoreCase(currentSchema))) {
                    continue;
                }
                String name = rs.getString("TABLE_NAME");
                if (!isExcludedTable(name)) {
                    tables.add(name);
                }
            }
        }
        tables.sort(String.CASE_INSENSITIVE_ORDER);
        return tables;
    }

    static List<Column> columns(Connection conn, String table) throws SQLException {
        List<Column> list = new ArrayList<>();
        Set<String> pks = primaryKeys(conn, table);
        DatabaseMetaData md = conn.getMetaData();
        String currentSchema = conn.getSchema();
        try (ResultSet rs = md.getColumns(conn.getCatalog(), currentSchema, table, "%")) {
            while (rs.next()) {
                String name = rs.getString(COLUMN_NAME);
                if (name != null) {
                    list.add(new Column(name, rs.getInt("DATA_TYPE"), pks.contains(name)));
                }
            }
        }
        return list;
    }

    static Set<String> primaryKeys(Connection conn, String table) throws SQLException {
        Set<String> set = new HashSet<>();
        DatabaseMetaData md = conn.getMetaData();
        String currentSchema = conn.getSchema();
        try (ResultSet rs = md.getPrimaryKeys(conn.getCatalog(), currentSchema, table)) {
            while (rs.next()) {
                String col = rs.getString(COLUMN_NAME);
                if (col != null) {
                    set.add(col);
                }
            }
        }
        return set;
    }

    static Map<String, String> actualTableNames(Connection conn) throws SQLException {
        Map<String, String> map = new HashMap<>();
        DatabaseMetaData md = conn.getMetaData();
        String currentSchema = conn.getSchema();
        try (ResultSet rs = md.getTables(conn.getCatalog(), currentSchema, "%", new String[]{"TABLE"})) {
            while (rs.next()) {
                String name = rs.getString("TABLE_NAME");
                if (name != null) {
                    map.put(name.toLowerCase(Locale.ROOT), name);
                }
            }
        }
        return map;
    }

    static Map<String, TargetColumn> actualColumns(Connection conn, String table) throws SQLException {
        Map<String, TargetColumn> result = new HashMap<>();
        DatabaseMetaData md = conn.getMetaData();
        String currentSchema = conn.getSchema();
        try (ResultSet rs = md.getColumns(conn.getCatalog(), currentSchema, table, "%")) {
            while (rs.next()) {
                String name = rs.getString(COLUMN_NAME);
                if (name != null) {
                    int dataType = rs.getInt("DATA_TYPE");
                    boolean nullable = rs.getInt("NULLABLE") != DatabaseMetaData.columnNoNulls;
                    String colDef = rs.getString("COLUMN_DEF");
                    result.put(name.toLowerCase(Locale.ROOT), new TargetColumn(name, dataType, nullable, colDef));
                }
            }
        }
        return result;
    }

    @SuppressWarnings("java:S2077") // Dynamic DDL safely uses validated identifiers from DatabaseMetaData
    static void createTable(Connection target, String table, List<Column> columns) throws SQLException {
        List<String> defs = new ArrayList<>();
        List<String> pks = new ArrayList<>();
        for (Column c : columns) {
            defs.add(q(c.name()) + " " + sqliteType(c.jdbcType()));
            if (c.pk()) {
                pks.add(q(c.name()));
            }
        }
        if (!pks.isEmpty()) {
            defs.add("PRIMARY KEY (" + String.join(",", pks) + ")");
        }
        try (Statement s = target.createStatement()) {
            s.execute(/* language=none */ "CREATE TABLE " + q(table) + " (" + String.join(",", defs) + ")");
        }
    }

    static String sqliteType(int jdbcType) {
        return switch (jdbcType) {
            case Types.INTEGER, Types.SMALLINT, Types.TINYINT, Types.BIGINT -> "INTEGER";
            case Types.FLOAT, Types.REAL, Types.DOUBLE, Types.NUMERIC, Types.DECIMAL -> "NUMERIC";
            case Types.BLOB, Types.BINARY, Types.VARBINARY -> "BLOB";
            default -> "TEXT";
        };
    }

    @SuppressWarnings("java:S2077")
    static void createH2Table(Connection conn, String tableName, List<Column> columns) throws SQLException {
        if (columns == null || columns.isEmpty()) {
            return;
        }
        List<String> defs = new ArrayList<>();
        List<String> pks = new ArrayList<>();
        for (Column col : columns) {
            String colName = col.name().toUpperCase(Locale.ROOT);
            defs.add(q(colName) + " " + h2Type(col));
            if (col.pk()) {
                pks.add(q(colName));
            }
        }
        if (!pks.isEmpty()) {
            defs.add("PRIMARY KEY (" + String.join(", ", pks) + ")");
        }
        String sql = /* language=none */ "CREATE TABLE IF NOT EXISTS " + q(tableName.toUpperCase(Locale.ROOT))
                + " (" + String.join(", ", defs) + ")";
        try (Statement s = conn.createStatement()) {
            s.execute(sql);
        }
    }

    static String h2Type(Column c) {
        return switch (c.jdbcType()) {
            case Types.INTEGER, Types.BIGINT -> {
                String lower = c.name().toLowerCase(Locale.ROOT);
                if (c.pk() && (lower.equals("id") || lower.endsWith("_id"))) {
                    yield "BIGINT GENERATED BY DEFAULT AS IDENTITY";
                }
                yield "BIGINT";
            }
            case Types.SMALLINT, Types.TINYINT -> "INTEGER";
            case Types.BIT, Types.BOOLEAN -> "BOOLEAN";
            case Types.DOUBLE, Types.FLOAT, Types.REAL -> "DOUBLE PRECISION";
            case Types.NUMERIC, Types.DECIMAL -> "NUMERIC(19, 4)";
            case Types.DATE -> "DATE";
            case Types.TIME, Types.TIME_WITH_TIMEZONE -> "TIME";
            case Types.TIMESTAMP -> "TIMESTAMP";
            case Types.TIMESTAMP_WITH_TIMEZONE -> "TIMESTAMP WITH TIME ZONE";
            case Types.CLOB, Types.NCLOB, Types.LONGVARCHAR, Types.LONGNVARCHAR -> "TEXT";
            case Types.BLOB, Types.BINARY, Types.VARBINARY, Types.LONGVARBINARY -> "VARBINARY";
            default -> {
                String lower = c.name().toLowerCase(Locale.ROOT);
                if (lower.contains("amount") || lower.contains("balance") || lower.contains("price") || lower.contains("rate")) {
                    yield "NUMERIC(19, 4)";
                }
                if (lower.contains("date") || lower.contains("time") || lower.equals("created_at") || lower.equals("updated_at")) {
                    yield "TIMESTAMP";
                }
                if (lower.equals("id") || lower.endsWith("_id")) {
                    yield "BIGINT";
                }
                if (lower.equals("enabled") || lower.startsWith("is_")) {
                    yield "BOOLEAN";
                }
                if (lower.equals("description") || lower.equals("notes") || lower.contains("json") || lower.contains("content")) {
                    yield "TEXT";
                }
                yield "VARCHAR(1000)";
            }
        };
    }

    /**
     * SQLite has no date type, and its JDBC driver stores java.sql.Date/Timestamp as epoch milliseconds. H2 cannot
     * read those back into a DATE or TIMESTAMP column, so every restore of a table with a date failed. Writing the
     * JDBC text form ("2026-10-01", "2026-10-01 12:30:00.123456") round-trips through both databases.
     *
     * <p>Extracting {@link LocalDate}, {@link LocalTime}, and {@link LocalDateTime} via JDBC 4.2 typed reads avoids
     * {@link java.sql.Date}/{@link Timestamp} timezone conversion drift if the driver cached a different JVM timezone.</p>
     */
    static Object exportColumnValue(ResultSet rs, Column col) throws SQLException {
        try {
            switch (col.jdbcType()) {
                case Types.DATE -> {
                    LocalDate date = rs.getObject(col.name(), LocalDate.class);
                    return date != null ? date.toString() : null;
                }
                case Types.TIME, Types.TIME_WITH_TIMEZONE -> {
                    LocalTime time = rs.getObject(col.name(), LocalTime.class);
                    return time != null ? time.toString() : null;
                }
                case Types.TIMESTAMP -> {
                    LocalDateTime ts = rs.getObject(col.name(), LocalDateTime.class);
                    return ts != null ? Timestamp.valueOf(ts).toString() : null;
                }
                default -> { /* fall through to generic exportValue */ }
            }
        } catch (SQLException | AbstractMethodError _) {
            // Fall back to untyped read if a driver/mock does not support JDBC 4.2 temporal mapping.
        }
        return exportValue(rs.getObject(col.name()));
    }

    static Object exportValue(Object value) {
        if (value instanceof java.sql.Timestamp
                || value instanceof java.sql.Date
                || value instanceof java.sql.Time
                || value instanceof java.time.temporal.TemporalAccessor) {
            return value.toString();
        }
        return value;
    }

    static Object normalize(Object value) {
        if (value instanceof java.sql.Timestamp ts) {
            return ts.toString();
        }
        if (value instanceof java.sql.Date d) {
            return d.toString();
        }
        return value;
    }

    static void loadSqliteDriver() {
        try {
            Class.forName("org.sqlite.JDBC");
        } catch (ClassNotFoundException e) {
            throw new IllegalStateException("SQLite JDBC driver not available", e);
        }
    }

    static void moveAtomically(Path source, Path target) throws IOException {
        try {
            Files.move(source, target, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
        } catch (AtomicMoveNotSupportedException _) {
            Files.move(source, target, StandardCopyOption.REPLACE_EXISTING);
        }
    }
}
