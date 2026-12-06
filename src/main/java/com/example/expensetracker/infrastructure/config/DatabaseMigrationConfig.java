package com.example.expensetracker.infrastructure.config;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.context.event.ApplicationStartedEvent;
import org.springframework.context.event.EventListener;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import javax.sql.DataSource;
import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.Statement;
import java.util.List;
import java.util.Locale;

/**
 * Applies idempotent schema initialization on application startup for columns
 * across application entities (e.g. {@code currency}, {@code account_locked},
 * {@code security_pin_hash}, {@code role}, or {@code enabled} on {@link com.example.expensetracker.domain.user.model.User}).
 *
 * <p><b>Database Portability:</b> Executes {@code ALTER TABLE ... ADD COLUMN IF NOT EXISTS}
 * for PostgreSQL environments. Non-Postgres test environments catch non-fatal DDL errors gracefully,
 * where schema setup is managed by JPA {@code ddl-auto}.</p>
 *
 * <p>Runs via {@link ApplicationStartedEvent} at {@code @Order(1)} to guarantee all required
 * schema columns are initialized before dependent services execute.</p>
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class DatabaseMigrationConfig {

    private final DataSource dataSource;

    @EventListener(ApplicationStartedEvent.class)
    @Order(1)
    public void runSchemaMigrations() {
        log.info("Checking and applying database schema migrations...");
        try (Connection conn = dataSource.getConnection();
             Statement stmt = conn.createStatement()) {

            // Ensure required columns exist in PostgreSQL users table
            try {
                //noinspection SqlNoDataSourceInspection
                stmt.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS currency VARCHAR(10) DEFAULT 'INR'");
                log.info("Verified 'currency' column in users table.");
            } catch (Exception e) {
                log.warn("Migration warning on users.currency: {}", e.getMessage());
            }

            try {
                //noinspection SqlNoDataSourceInspection
                stmt.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS account_locked BOOLEAN DEFAULT FALSE");
            } catch (Exception e) {
                log.warn("Migration warning on users.account_locked: {}", e.getMessage());
            }

            try {
                //noinspection SqlNoDataSourceInspection
                stmt.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS enabled BOOLEAN DEFAULT TRUE");
            } catch (Exception e) {
                log.warn("Migration warning on users.enabled: {}", e.getMessage());
            }

            try {
                //noinspection SqlNoDataSourceInspection
                stmt.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS security_pin_hash VARCHAR(255)");
            } catch (Exception e) {
                log.warn("Migration warning on users.security_pin_hash: {}", e.getMessage());
            }

            try {
                //noinspection SqlNoDataSourceInspection
                stmt.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS failed_pin_attempts INT DEFAULT 0");
            } catch (Exception e) {
                log.warn("Migration warning on users.failed_pin_attempts: {}", e.getMessage());
            }

            try {
                //noinspection SqlNoDataSourceInspection
                stmt.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS pin_locked_until TIMESTAMP");
            } catch (Exception e) {
                log.warn("Migration warning on users.pin_locked_until: {}", e.getMessage());
            }

            try {
                //noinspection SqlNoDataSourceInspection
                stmt.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS role VARCHAR(32) DEFAULT 'ROLE_USER'");
                log.info("Verified 'role' column in users table.");
            } catch (Exception e) {
                log.warn("Migration warning on users.role: {}", e.getMessage());
            }

            try {
                // Migrate legacy is_admin boolean column if it was present in restored older snapshots
                //noinspection SqlNoDataSourceInspection
                stmt.execute("UPDATE users SET role = 'ROLE_SUPER_ADMIN' WHERE is_admin = TRUE AND (role IS NULL OR role = 'ROLE_USER')");
            } catch (Exception _) {
                // Ignored if is_admin column does not exist
            }

            syncIdentitySequences(conn);

        } catch (Exception e) {
            log.warn("Database schema migration notice: {}", e.getMessage());
        }
    }

    private void syncIdentitySequences(Connection conn) {
        String product = "";
        try {
            product = conn.getMetaData().getDatabaseProductName().toLowerCase(Locale.ROOT);
        } catch (Exception _) {
            return;
        }
        boolean isH2 = product.contains("h2");
        boolean isPostgres = product.contains("postgres");
        if (!isH2 && !isPostgres) {
            return;
        }
        List<String> tables = List.of(
                "users", "categories", "expenses", "incomes", "budget",
                "savings_goals", "loan_adjustments", "recurring_expense",
                "app_notifications", "notification_preferences", "device_tokens",
                "ml_feedback", "monthly_report_logs", "user_appearance",
                "webauthn_credentials", "password_reset_otp", "admin_audit_logs"
        );
        for (String table : tables) {
            try (Statement s = conn.createStatement()) {
                if (isH2) {
                    try (ResultSet rs = s.executeQuery("SELECT COALESCE(MAX(id), 0) + 1 FROM " + table)) {
                        if (rs.next()) {
                            long nextId = Math.max(1L, rs.getLong(1));
                            s.execute("ALTER TABLE " + table + " ALTER COLUMN id RESTART WITH " + nextId);
                        }
                    }
                } else {
                    s.execute("SELECT setval(pg_get_serial_sequence('" + table + "', 'id'), COALESCE((SELECT MAX(id) FROM " + table + "), 1), (SELECT MAX(id) IS NOT NULL FROM " + table + "))");
                }
            } catch (Exception e) {
                log.debug("Sequence sync skipped for {}: {}", table, e.getMessage());
            }
        }
    }
}
