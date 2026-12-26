package com.example.expensetracker.infrastructure.config.data;

import com.zaxxer.hikari.HikariConfig;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import static org.junit.jupiter.api.Assertions.*;

@DisplayName("ResilientFallbackDataSourceConfig Unit Tests")
class ResilientFallbackDataSourceConfigTest {

    @Test
    @DisplayName("resolveDriverClassName: infers PostgreSQL driver when Neon URL is paired with blank or H2 default driver")
    void resolveDriverClassName_postgresUrlWithH2OrBlankDriver_infersPostgresDriver() {
        String neonUrl = "jdbc:postgresql://ep-demo-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require";

        assertEquals("org.postgresql.Driver",
                ResilientFallbackDataSourceConfig.resolveDriverClassName(neonUrl, "org.h2.Driver"));
        assertEquals("org.postgresql.Driver",
                ResilientFallbackDataSourceConfig.resolveDriverClassName(neonUrl, "  "));
        assertEquals("org.postgresql.Driver",
                ResilientFallbackDataSourceConfig.resolveDriverClassName(neonUrl, null));
        assertEquals("org.postgresql.Driver",
                ResilientFallbackDataSourceConfig.resolveDriverClassName(neonUrl, "org.postgresql.Driver"));
    }

    @Test
    @DisplayName("resolveDriverClassName: preserves H2 driver for H2 URLs including MODE=PostgreSQL")
    void resolveDriverClassName_h2Url_preservesH2Driver() {
        assertFalse(ResilientFallbackDataSourceConfig.isPostgresUrl("jdbc:h2:mem:testdb;MODE=PostgreSQL"));
        assertFalse(ResilientFallbackDataSourceConfig.isPostgresUrl("jdbc:h2:file:./expensetracker_db;MODE=PostgreSQL;AUTO_SERVER=TRUE"));
        assertEquals("org.h2.Driver",
                ResilientFallbackDataSourceConfig.resolveDriverClassName("jdbc:h2:mem:expensetrackerdb", "org.h2.Driver"));
        assertEquals("org.h2.Driver",
                ResilientFallbackDataSourceConfig.resolveDriverClassName("jdbc:h2:mem:testdb;MODE=PostgreSQL", "org.h2.Driver"));
    }

    @Test
    @DisplayName("buildPrimaryHikariConfig: applies Neon serverless defaults and infers driver when hikari properties are unset")
    void buildPrimaryHikariConfig_neonDefaultsApplied() {
        ResilientFallbackDataSourceConfig config = new ResilientFallbackDataSourceConfig();
        ReflectionTestUtils.setField(config, "primaryUrl",
                "jdbc:postgresql://ep-demo-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require");
        ReflectionTestUtils.setField(config, "primaryDriver", "org.h2.Driver");
        ReflectionTestUtils.setField(config, "primaryUsername", "neondb_owner");
        ReflectionTestUtils.setField(config, "primaryPassword", "secret");

        HikariConfig hikari = config.buildPrimaryHikariConfig();

        assertEquals("org.postgresql.Driver", hikari.getDriverClassName());
        assertEquals(5, hikari.getMaximumPoolSize());
        assertEquals(0, hikari.getMinimumIdle());
        assertEquals(15_000L, hikari.getConnectionTimeout());
        assertEquals(5_000L, hikari.getValidationTimeout());
        assertEquals(60_000L, hikari.getIdleTimeout());
        assertEquals(300_000L, hikari.getMaxLifetime());
        assertEquals(0L, hikari.getKeepaliveTime());
        assertEquals("require", hikari.getDataSourceProperties().getProperty("sslmode"));
        assertEquals("true", hikari.getDataSourceProperties().getProperty("reWriteBatchedInserts"));
        assertEquals("ExpenseTrackerPro", hikari.getDataSourceProperties().getProperty("ApplicationName"));
    }

    @Test
    @DisplayName("buildPrimaryHikariConfig: honors explicit spring.datasource.hikari.* overrides")
    void buildPrimaryHikariConfig_honorsExplicitHikariProperties() {
        ResilientFallbackDataSourceConfig config = new ResilientFallbackDataSourceConfig();
        ReflectionTestUtils.setField(config, "primaryUrl",
                "jdbc:postgresql://ep-demo.aws.neon.tech/neondb");
        ReflectionTestUtils.setField(config, "primaryDriver", "org.postgresql.Driver");
        ReflectionTestUtils.setField(config, "primaryUsername", "neondb_owner");
        ReflectionTestUtils.setField(config, "primaryPassword", "secret");
        ReflectionTestUtils.setField(config, "hikariMaximumPoolSize", 8);
        ReflectionTestUtils.setField(config, "hikariMinimumIdle", 2);
        ReflectionTestUtils.setField(config, "hikariConnectionTimeoutMs", 20_000L);
        ReflectionTestUtils.setField(config, "hikariValidationTimeoutMs", 3_000L);
        ReflectionTestUtils.setField(config, "hikariIdleTimeoutMs", 90_000L);
        ReflectionTestUtils.setField(config, "hikariMaxLifetimeMs", 240_000L);
        ReflectionTestUtils.setField(config, "hikariKeepaliveTimeMs", 30_000L);

        HikariConfig hikari = config.buildPrimaryHikariConfig();

        assertEquals(8, hikari.getMaximumPoolSize());
        assertEquals(2, hikari.getMinimumIdle());
        assertEquals(20_000L, hikari.getConnectionTimeout());
        assertEquals(3_000L, hikari.getValidationTimeout());
        assertEquals(90_000L, hikari.getIdleTimeout());
        assertEquals(240_000L, hikari.getMaxLifetime());
        assertEquals(30_000L, hikari.getKeepaliveTime());
    }
}
