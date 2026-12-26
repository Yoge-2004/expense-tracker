package com.example.expensetracker.infrastructure.config.data;

import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.context.event.ApplicationStartedEvent;
import org.springframework.context.event.EventListener;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import javax.sql.DataSource;
import java.sql.Connection;
import java.sql.DatabaseMetaData;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Savepoint;
import java.sql.Statement;
import java.sql.Types;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.regex.Pattern;

/**
 * Applies idempotent schema initialization on application startup for columns
 * across application entities (e.g. {@code currency}, {@code account_locked},
 * {@code security_pin_hash}, {@code role}, or {@code enabled} on {@link com.example.expensetracker.domain.user.model.User}).
 *
 * <p><b>Database Portability:</b> Executes {@code ALTER TABLE ... ADD COLUMN IF NOT EXISTS}
 * for PostgreSQL and H2 environments, isolating each statement with a {@link Savepoint} when
 * {@code autoCommit} is disabled so a single non-fatal DDL error cannot abort a PostgreSQL transaction.</p>
 *
 * <p>Runs via {@link ApplicationStartedEvent} at {@code @Order(1)} to guarantee all required
 * schema columns are initialized before dependent services execute.</p>
 */
@Slf4j
@Component
@SuppressWarnings("java:S2077") // Dynamic DDL/sequence SQL uses strictly validated SAFE_IDENTIFIER table/column names
public class DatabaseMigrationConfig {

    private static final Pattern SAFE_IDENTIFIER = Pattern.compile("^[a-zA-Z0-9_]+$");

    private record ColumnMigration(String table, String column, String definition, boolean logVerified) {}

    private static final List<ColumnMigration> COLUMN_MIGRATIONS = List.of(
            new ColumnMigration("users", "currency", "VARCHAR(10) DEFAULT 'INR'", true),
            new ColumnMigration("users", "account_locked", "BOOLEAN DEFAULT FALSE", false),
            new ColumnMigration("users", "enabled", "BOOLEAN DEFAULT TRUE", false),
            new ColumnMigration("users", "security_pin_hash", "VARCHAR(255)", false),
            new ColumnMigration("users", "failed_pin_attempts", "INT DEFAULT 0", false),
            new ColumnMigration("users", "pin_locked_until", "TIMESTAMP", false),
            new ColumnMigration("users", "role", "VARCHAR(32) DEFAULT 'ROLE_USER'", true)
    );

    @FunctionalInterface
    private interface SqlAction {
        void run() throws SQLException;
    }

    private final DataSource dataSource;

    public DatabaseMigrationConfig(DataSource dataSource) {
        this.dataSource = Objects.requireNonNull(dataSource, "dataSource must not be null");
    }

    /** Executes {@code runSchemaMigrations} (run schema migrations). */
    @EventListener(ApplicationStartedEvent.class)
    @Order(1)
    public void runSchemaMigrations() {
        log.info("Checking and applying database schema migrations...");
        try (Connection conn = dataSource.getConnection()) {
            applyColumnMigrations(conn);
            migrateLegacyAdminFlag(conn);
            syncIdentitySequences(conn);
            if (!conn.getAutoCommit()) {
                conn.commit();
            }
        } catch (Exception e) {
            log.warn("Database schema migration notice: {}", LoggingUtils.sanitize(e.getMessage()));
        }
    }

    private void applyColumnMigrations(Connection conn) {
        for (ColumnMigration migration : COLUMN_MIGRATIONS) {
            if (!SAFE_IDENTIFIER.matcher(migration.table()).matches()
                    || !SAFE_IDENTIFIER.matcher(migration.column()).matches()) {
                continue;
            }
            executeIsolated(conn, migration.table() + "." + migration.column(), true, () -> {
                try (Statement stmt = conn.createStatement()) {
                    //noinspection SqlNoDataSourceInspection
                    stmt.execute("ALTER TABLE " + migration.table()
                            + " ADD COLUMN IF NOT EXISTS " + migration.column()
                            + " " + migration.definition());
                    if (migration.logVerified()) {
                        log.info("Verified '{}' column in {} table.", migration.column(), migration.table());
                    }
                }
            });
        }
    }

    private void migrateLegacyAdminFlag(Connection conn) {
        if (!hasColumn(conn, "users", "is_admin")) {
            return;
        }
        // Only backfill rows with missing/blank roles, then clear is_admin so demoted ROLE_USER
        // accounts are never resurrected as ROLE_SUPER_ADMIN on subsequent restarts.
        executeIsolated(conn, "users.is_admin backfill", true, () -> {
            try (Statement stmt = conn.createStatement()) {
                //noinspection SqlNoDataSourceInspection
                stmt.execute("UPDATE users SET role = 'ROLE_SUPER_ADMIN', is_admin = FALSE "
                        + "WHERE is_admin = TRUE AND (role IS NULL OR TRIM(role) = '')");
                //noinspection SqlNoDataSourceInspection
                stmt.execute("UPDATE users SET is_admin = FALSE WHERE is_admin = TRUE");
            }
        });
    }

    private void syncIdentitySequences(Connection conn) {
        String product = resolveDatabaseProduct(conn);
        boolean isH2 = product.contains("h2");
        boolean isPostgres = product.contains("postgres");
        if (!isH2 && !isPostgres) {
            return;
        }
        List<String> tables = discoverNumericIdTables(conn, isH2);
        for (String table : tables) {
            executeIsolated(conn, "sequence sync for " + table, false, () -> {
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

    private static List<String> discoverNumericIdTables(Connection conn, boolean requireAutoIncrement) {
        List<String> tables = new ArrayList<>();
        try {
            DatabaseMetaData md = conn.getMetaData();
            String catalog = conn.getCatalog();
            String schema = conn.getSchema();
            try (ResultSet rs = md.getTables(catalog, schema, "%", new String[]{"TABLE"})) {
                while (rs.next()) {
                    String name = rs.getString("TABLE_NAME");
                    if (name == null || !SAFE_IDENTIFIER.matcher(name).matches()) {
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

    private static boolean hasColumn(Connection conn, String tableName, String columnName) {
        try {
            DatabaseMetaData md = conn.getMetaData();
            try (ResultSet rs = md.getColumns(conn.getCatalog(), conn.getSchema(), "%", "%")) {
                while (rs.next()) {
                    if (tableName.equalsIgnoreCase(rs.getString("TABLE_NAME"))
                            && columnName.equalsIgnoreCase(rs.getString("COLUMN_NAME"))) {
                        return true;
                    }
                }
            }
        } catch (SQLException e) {
            log.debug("Column check failed for {}.{}: {}",
                    LoggingUtils.sanitize(tableName), LoggingUtils.sanitize(columnName),
                    LoggingUtils.sanitize(e.getMessage()));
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

    private static void executeIsolated(Connection conn, String label, boolean warnOnError, SqlAction action) {
        Savepoint savepoint = null;
        try {
            if (!conn.getAutoCommit()) {
                savepoint = conn.setSavepoint();
            }
            action.run();
            if (savepoint != null) {
                conn.releaseSavepoint(savepoint);
            }
        } catch (Exception e) {
            if (savepoint != null) {
                try {
                    conn.rollback(savepoint);
                } catch (SQLException rollbackEx) {
                    log.debug("Savepoint rollback failed for {}: {}",
                            LoggingUtils.sanitize(label), LoggingUtils.sanitize(rollbackEx.getMessage()));
                }
            }
            if (warnOnError) {
                log.warn("Migration warning on {}: {}",
                        LoggingUtils.sanitize(label), LoggingUtils.sanitize(e.getMessage()));
            } else {
                log.debug("Migration step skipped for {}: {}",
                        LoggingUtils.sanitize(label), LoggingUtils.sanitize(e.getMessage()));
            }
        }
    }
}
