package com.example.expensetracker.infrastructure.config.data;

import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import java.sql.Connection;
import java.sql.DatabaseMetaData;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Savepoint;
import java.sql.Statement;
import java.util.List;
import java.util.Objects;
import java.util.regex.Pattern;
import javax.sql.DataSource;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.context.event.ApplicationStartedEvent;
import org.springframework.context.event.EventListener;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;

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
@SuppressWarnings("java:S2077") // Dynamic DDL uses strictly validated SAFE_IDENTIFIER table/column names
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
            applyColumnMigrations(conn);
            migrateLegacyAdminFlag(conn);
            DatabaseSequenceSynchronizer.syncIdentitySequences(
                    conn, SAFE_IDENTIFIER, DatabaseMigrationConfig::executeIsolated);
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
