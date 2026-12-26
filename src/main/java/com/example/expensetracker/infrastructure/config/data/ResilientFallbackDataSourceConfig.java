package com.example.expensetracker.infrastructure.config.data;

import com.zaxxer.hikari.HikariConfig;
import com.zaxxer.hikari.HikariDataSource;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Primary;

import javax.sql.DataSource;
import java.io.File;
import java.time.Clock;
import java.util.Locale;
import java.util.TimeZone;

import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import com.example.expensetracker.infrastructure.resilience.fallback.ResilientRoutingDataSource;

/**
 * Provides a local emergency datastore for environments where the primary database
 * becomes temporarily unreachable. The local store is NOT treated as a replica:
 * it is a mirror that is refreshed while the primary is healthy, and whatever is written
 * to it during an outage is merged back into the primary when it recovers (see
 * {@link com.example.expensetracker.infrastructure.resilience.fallback.FallbackRecoveryCoordinator}).
 * Production authority remains Neon PostgreSQL.
 */
@Slf4j
@Configuration
public class ResilientFallbackDataSourceConfig {

    private static final String POSTGRES_DRIVER = "org.postgresql.Driver";
    private static final String H2_DRIVER = "org.h2.Driver";

    static {
        TimeZone.setDefault(TimeZone.getTimeZone("UTC"));
    }

    @Value("${spring.datasource.url:jdbc:h2:mem:expensetrackerdb}")
    private String primaryUrl;

    @Value("${spring.datasource.driver-class-name:org.h2.Driver}")
    private String primaryDriver;

    @Value("${spring.datasource.username:sa}")
    private String primaryUsername;

    @Value("${spring.datasource.password:}")
    private String primaryPassword;

    @Value("${spring.datasource.hikari.maximum-pool-size:-1}")
    private int hikariMaximumPoolSize = -1;

    @Value("${spring.datasource.hikari.minimum-idle:-1}")
    private int hikariMinimumIdle = -1;

    @Value("${spring.datasource.hikari.connection-timeout:-1}")
    private long hikariConnectionTimeoutMs = -1;

    @Value("${spring.datasource.hikari.validation-timeout:-1}")
    private long hikariValidationTimeoutMs = -1;

    @Value("${spring.datasource.hikari.idle-timeout:-1}")
    private long hikariIdleTimeoutMs = -1;

    @Value("${spring.datasource.hikari.max-lifetime:-1}")
    private long hikariMaxLifetimeMs = -1;

    @Value("${spring.datasource.hikari.keepalive-time:-1}")
    private long hikariKeepaliveTimeMs = -1;

    @Value("${app.fallback-db-path:${DATA_DIR:/data}/expensetracker_fallback}")
    private String fallbackDbPath;

    @Value("${app.fallback-db.password:${FALLBACK_DB_PASSWORD:}}")
    private String fallbackDbPassword;

    /** Executes {@code dataSource} (data source). */
    @Bean
    @Primary
    public DataSource dataSource(ObjectProvider<Clock> clockProvider) {
        TimeZone.setDefault(TimeZone.getTimeZone("UTC"));
        Clock clock = clockProvider != null ? clockProvider.getIfAvailable(Clock::systemUTC) : Clock.systemUTC();

        HikariConfig primaryConfig = buildPrimaryHikariConfig();

        boolean isH2Primary = primaryUrl != null && primaryUrl.contains(":h2:");
        HikariDataSource primaryDs;
        try {
            primaryDs = new HikariDataSource(primaryConfig);
        } catch (Exception e) {
            if (isH2Primary) {
                throw new IllegalStateException(
                        "Primary H2 database pool could not initialize: " + e.getClass().getSimpleName(), e);
            }
            log.warn("Primary database pool could not initialize ({}): {}",
                    e.getClass().getSimpleName(), LoggingUtils.sanitize(e.getMessage()));
            primaryDs = null;
        }

        if (isH2Primary) {
            return primaryDs;
        }

        File fallbackFile = new File(fallbackDbPath).getAbsoluteFile();
        File parent = fallbackFile.getParentFile();
        if (parent != null && !parent.exists() && !parent.mkdirs()) {
            log.warn("Could not create fallback database directory: {}", parent);
        }

        HikariConfig fallbackConfig = new HikariConfig();
        fallbackConfig.setJdbcUrl("jdbc:h2:file:" + fallbackFile.getPath() + ";AUTO_SERVER=TRUE;MODE=PostgreSQL");
        fallbackConfig.setDriverClassName(H2_DRIVER);
        fallbackConfig.setUsername("sa");
        fallbackConfig.setPassword(fallbackDbPassword != null ? fallbackDbPassword : "");
        fallbackConfig.setConnectionTimeout(5000);
        fallbackConfig.setMaximumPoolSize(10);
        fallbackConfig.setMinimumIdle(0);
        fallbackConfig.setPoolName("FallbackHikariPool");
        HikariDataSource fallbackDs = new HikariDataSource(fallbackConfig);

        log.info("Emergency fallback database path: {}", fallbackFile);
        return new ResilientRoutingDataSource(primaryDs, fallbackDs, clock);
    }

    /**
     * Builds the primary {@link HikariConfig}, honoring {@code spring.datasource.hikari.*}
     * properties when configured and applying Neon/PostgreSQL-safe defaults and driver
     * auto-inference otherwise. Package-private for unit testing.
     */
    HikariConfig buildPrimaryHikariConfig() {
        boolean isPostgresPrimary = isPostgresUrl(primaryUrl);
        String resolvedDriver = resolveDriverClassName(primaryUrl, primaryDriver);

        HikariConfig primaryConfig = new HikariConfig();
        primaryConfig.setJdbcUrl(primaryUrl);
        if (resolvedDriver != null && !resolvedDriver.isBlank()) {
            primaryConfig.setDriverClassName(resolvedDriver);
        }
        primaryConfig.setUsername(primaryUsername);
        primaryConfig.setPassword(primaryPassword);
        primaryConfig.setConnectionTimeout(hikariConnectionTimeoutMs > 0 ? hikariConnectionTimeoutMs : 15_000L);
        primaryConfig.setValidationTimeout(hikariValidationTimeoutMs > 0 ? hikariValidationTimeoutMs : 5_000L);
        primaryConfig.setConnectionTestQuery("SELECT 1");
        primaryConfig.setInitializationFailTimeout(-1);
        primaryConfig.setMaximumPoolSize(hikariMaximumPoolSize > 0 ? hikariMaximumPoolSize : (isPostgresPrimary ? 5 : 10));
        primaryConfig.setMinimumIdle(Math.max(hikariMinimumIdle, 0));
        primaryConfig.setPoolName("PrimaryHikariPool");

        if (hikariIdleTimeoutMs >= 0) {
            primaryConfig.setIdleTimeout(hikariIdleTimeoutMs);
        } else if (isPostgresPrimary) {
            primaryConfig.setIdleTimeout(60_000L);
        }

        if (hikariMaxLifetimeMs >= 0) {
            primaryConfig.setMaxLifetime(hikariMaxLifetimeMs);
        } else if (isPostgresPrimary) {
            primaryConfig.setMaxLifetime(300_000L);
        }

        if (hikariKeepaliveTimeMs >= 0) {
            primaryConfig.setKeepaliveTime(hikariKeepaliveTimeMs);
        } else if (isPostgresPrimary) {
            primaryConfig.setKeepaliveTime(0L);
        }

        if (isPostgresPrimary) {
            primaryConfig.addDataSourceProperty("sslmode", "require");
            primaryConfig.addDataSourceProperty("connectTimeout", "15");
            primaryConfig.addDataSourceProperty("socketTimeout", "30");
            primaryConfig.addDataSourceProperty("ApplicationName", "ExpenseTrackerPro");
            primaryConfig.addDataSourceProperty("reWriteBatchedInserts", "true");
        }

        return primaryConfig;
    }

    static boolean isPostgresUrl(String url) {
        if (url == null) {
            return false;
        }
        String lower = url.trim().toLowerCase(Locale.ROOT);
        if (lower.startsWith("jdbc:h2:")) {
            return false;
        }
        return lower.startsWith("jdbc:postgresql:") || lower.contains("neon.tech");
    }

    static String resolveDriverClassName(String url, String configuredDriver) {
        if (isPostgresUrl(url)
                && (configuredDriver == null || configuredDriver.isBlank() || H2_DRIVER.equals(configuredDriver.trim()))) {
            log.info("Inferred {} for PostgreSQL/Neon JDBC URL (configured driver was '{}')",
                    POSTGRES_DRIVER, configuredDriver);
            return POSTGRES_DRIVER;
        }
        return configuredDriver;
    }
}
