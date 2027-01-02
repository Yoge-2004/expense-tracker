package com.example.expensetracker.infrastructure.config.data;

import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import com.example.expensetracker.infrastructure.resilience.fallback.PrimarySchemaRepairer;
import java.sql.Connection;
import java.sql.DatabaseMetaData;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Savepoint;
import java.sql.Statement;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.Set;
import java.util.regex.Pattern;
import javax.sql.DataSource;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.context.event.ApplicationStartedEvent;
import org.springframework.context.event.EventListener;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;

/**
 * Applies idempotent schema initialization on application startup and primary database recovery
 * for columns across application entities (including {@code users}, {@code savings_goals},
 * {@code recurring_expense}, and {@code incomes}).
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
@SuppressWarnings("java:S2077") // Dynamic DDL uses strictly validated SAFE_IDENTIFIER table/column names
public class DatabaseMigrationConfig implements PrimarySchemaRepairer {

    private static final Pattern SAFE_IDENTIFIER = Pattern.compile("^[a-zA-Z0-9_]+$");

    private record ColumnMigration(String table, String column, String definition, boolean logVerified) {}

    private static final List<ColumnMigration> COLUMN_MIGRATIONS = List.of(
            new ColumnMigration("users", "currency", "VARCHAR(10) DEFAULT 'INR'", true),
            new ColumnMigration("users", "account_locked", "BOOLEAN DEFAULT FALSE", false),
            new ColumnMigration("users", "enabled", "BOOLEAN DEFAULT TRUE", false),
            new ColumnMigration("users", "security_pin_hash", "VARCHAR(255)", false),
            new ColumnMigration("users", "failed_pin_attempts", "INT DEFAULT 0", false),
            new ColumnMigration("users", "pin_locked_until", "TIMESTAMP", false),
            new ColumnMigration("users", "role", "VARCHAR(32) DEFAULT 'ROLE_USER'", true),
            new ColumnMigration("savings_goals", "is_recurring", "BOOLEAN DEFAULT FALSE", false),
            new ColumnMigration("savings_goals", "recurring_amount", "NUMERIC(12, 2)", false),
            new ColumnMigration("savings_goals", "frequency", "VARCHAR(20)", false),
            new ColumnMigration("savings_goals", "interval_days", "INT", false),
            new ColumnMigration("savings_goals", "next_due_date", "DATE", false),
            new ColumnMigration("savings_goals", "recurrence_anchor", "DATE", true),
            new ColumnMigration("savings_goals", "end_date", "DATE", false),
            new ColumnMigration("recurring_expense", "frequency", "VARCHAR(20)", false),
            new ColumnMigration("recurring_expense", "interval_days", "INT", false),
            new ColumnMigration("recurring_expense", "next_due_date", "DATE", false),
            new ColumnMigration("recurring_expense", "recurrence_anchor", "DATE", true),
            new ColumnMigration("incomes", "interval_days", "INT", false),
            new ColumnMigration("incomes", "next_due_date", "DATE", false),
            new ColumnMigration("incomes", "income_kind", "VARCHAR(20)", false),
            new ColumnMigration("incomes", "counts_toward_month", "VARCHAR(7)", false),
            new ColumnMigration("incomes", "reimbursed_category_id", "BIGINT", false)
    );

    @FunctionalInterface
    interface SqlAction {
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
            applyMigrationsToConnection(conn);
            if (!conn.getAutoCommit()) {
                conn.commit();
            }
        } catch (Exception e) {
            log.warn("Database schema migration notice: {}", LoggingUtils.sanitize(e.getMessage()));
        }
    }

    /**
     * Applies all idempotent column migrations, legacy admin backfill, and identity sequence
     * synchronization directly to an open connection (used both on startup and when recovering
     * to a primary PostgreSQL database after fallback mode).
     */
    @Override
    public void repair(Connection primaryConnection) {
        applyMigrationsToConnection(primaryConnection);
    }

    public static void applyMigrationsToConnection(Connection conn) {
        if (conn == null) {
            return;
        }
        applyColumnMigrations(conn);
        migrateLegacyAdminFlag(conn);
        DatabaseSequenceSynchronizer.syncIdentitySequences(
                conn, SAFE_IDENTIFIER, DatabaseMigrationConfig::executeIsolated);
    }

    private static void applyColumnMigrations(Connection conn) {
        Set<String> existingTables = discoverTableNames(conn);
        for (ColumnMigration migration : COLUMN_MIGRATIONS) {
            if (!SAFE_IDENTIFIER.matcher(migration.table()).matches()
                    || !SAFE_IDENTIFIER.matcher(migration.column()).matches()) {
                continue;
            }
            if (!existingTables.isEmpty()
                    && !existingTables.contains(migration.table().toLowerCase(Locale.ROOT))) {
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

    private static Set<String> discoverTableNames(Connection conn) {
        Set<String> tables = new HashSet<>();
        try {
            DatabaseMetaData md = conn.getMetaData();
            if (md == null) {
                return tables;
            }
            try (ResultSet rs = md.getTables(conn.getCatalog(), conn.getSchema(), "%", new String[]{"TABLE"})) {
                while (rs != null && rs.next()) {
                    String name = rs.getString("TABLE_NAME");
                    if (name != null && !name.isBlank()) {
                        tables.add(name.toLowerCase(Locale.ROOT));
                    }
                }
            }
        } catch (SQLException e) {
            log.debug("Table discovery skipped during column migrations: {}", LoggingUtils.sanitize(e.getMessage()));
        }
        return tables;
    }

    private static void migrateLegacyAdminFlag(Connection conn) {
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

    private static boolean hasColumn(Connection conn, String tableName, String columnName) {
        try {
            DatabaseMetaData md = conn.getMetaData();
            if (md == null) {
                return false;
            }
            try (ResultSet rs = md.getColumns(conn.getCatalog(), conn.getSchema(), "%", "%")) {
                while (rs != null && rs.next()) {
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
