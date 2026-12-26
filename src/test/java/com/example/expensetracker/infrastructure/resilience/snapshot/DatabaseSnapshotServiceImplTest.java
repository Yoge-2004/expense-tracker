package com.example.expensetracker.infrastructure.resilience.snapshot;

import org.h2.jdbcx.JdbcDataSource;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.test.util.ReflectionTestUtils;

import javax.sql.DataSource;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.Statement;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.HashSet;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.*;

@DisplayName("DatabaseSnapshotServiceImpl Unit Tests")
class DatabaseSnapshotServiceImplTest {

    private static final Instant FIXED_INSTANT = Instant.parse("2026-12-20T17:00:00Z");
    private static final Clock FIXED_CLOCK = Clock.fixed(FIXED_INSTANT, ZoneOffset.UTC);

    private DatabaseSnapshotServiceImpl snapshotService;
    private DataSource dataSource;

    @TempDir
    Path tempDir;

    @BeforeEach
    void setUp() throws Exception {
        JdbcDataSource ds = new JdbcDataSource();
        String dbUrl = "jdbc:h2:mem:test_snapshot_" + System.nanoTime() + ";DB_CLOSE_DELAY=-1;MODE=PostgreSQL";
        ds.setURL(dbUrl);
        ds.setUser("sa");
        ds.setPassword("");
        this.dataSource = ds;

        try (Connection conn = ds.getConnection(); Statement stmt = conn.createStatement()) {
            stmt.execute("CREATE TABLE users (id BIGINT PRIMARY KEY, name VARCHAR(255), email VARCHAR(255))");
            stmt.execute("INSERT INTO users VALUES (1, 'Test User', 'test@example.com')");
            stmt.execute("INSERT INTO users VALUES (2, 'Second User', 'second@example.com')");
        }

        Path fallbackPath = tempDir.resolve("fallback_db");
        snapshotService = new DatabaseSnapshotServiceImpl(dataSource, fallbackPath.toString(), FIXED_CLOCK);
    }

    @Test
    @DisplayName("encrypt and decrypt: roundtrip preserves identical file payload")
    void encryptAndDecrypt_roundTrip_success() throws Exception {
        Path plainFile = tempDir.resolve("source.txt");
        Path encFile = tempDir.resolve("source.txt.enc");
        Path decFile = tempDir.resolve("recovered.txt");

        String secretText = "Confidential Financial Records Snapshot 2026";
        Files.writeString(plainFile, secretText, StandardCharsets.UTF_8);

        String password = "UltraSecurePassword@2026!";
        DatabaseSnapshotServiceImpl.encrypt(plainFile, encFile, password);

        assertTrue(Files.exists(encFile));
        assertNotEquals(secretText, Files.readString(encFile, StandardCharsets.ISO_8859_1));

        DatabaseSnapshotServiceImpl.decrypt(encFile, decFile, password);

        assertTrue(Files.exists(decFile));
        assertEquals(secretText, Files.readString(decFile, StandardCharsets.UTF_8));
    }

    @Test
    @DisplayName("decrypt: fails with wrong password and preserves any pre-existing output file")
    void decrypt_wrongPassword_throwsExceptionAndPreservesExistingOutput() throws Exception {
        Path plainFile = tempDir.resolve("source_fail.txt");
        Path encFile = tempDir.resolve("source_fail.enc");
        Path decFile = tempDir.resolve("existing_valid.txt");

        Files.writeString(plainFile, "Secret Data", StandardCharsets.UTF_8);
        Files.writeString(decFile, "Previous Good Output", StandardCharsets.UTF_8);
        DatabaseSnapshotServiceImpl.encrypt(plainFile, encFile, "CorrectPassword123");

        assertThrows(Exception.class, () ->
                DatabaseSnapshotServiceImpl.decrypt(encFile, decFile, "WrongPassword456"));
        assertEquals("Previous Good Output", Files.readString(decFile, StandardCharsets.UTF_8));
    }

    @Test
    @DisplayName("encrypt and decrypt: reject same input and output file without truncating input")
    void crypto_sameInputAndOutput_rejectedWithoutTruncation() throws Exception {
        Path file = tempDir.resolve("same.txt");
        Files.writeString(file, "Do not truncate me", StandardCharsets.UTF_8);

        assertThrows(IllegalArgumentException.class, () ->
                DatabaseSnapshotServiceImpl.encrypt(file, file, "Password123"));
        assertThrows(IllegalArgumentException.class, () ->
                DatabaseSnapshotServiceImpl.decrypt(file, file, "Password123"));
        assertEquals("Do not truncate me", Files.readString(file, StandardCharsets.UTF_8));
    }

    @Test
    @DisplayName("decrypt: throws SecurityException on invalid magic header")
    void decrypt_corruptedHeader_throwsSecurityException() throws Exception {
        Path badHeaderFile = tempDir.resolve("bad_header.enc");
        byte[] corrupted = new byte[100];
        corrupted[0] = 'X';
        corrupted[1] = 'X';
        Files.write(badHeaderFile, corrupted);

        SecurityException ex = assertThrows(SecurityException.class, () ->
                DatabaseSnapshotServiceImpl.decrypt(badHeaderFile, tempDir.resolve("out.txt"), "Password"));
        assertTrue(ex.getMessage().contains("header"));
    }

    @Test
    @DisplayName("decrypt: throws SecurityException on truncated file size")
    void decrypt_truncatedFile_throwsSecurityException() throws Exception {
        Path truncatedFile = tempDir.resolve("truncated.enc");
        Files.write(truncatedFile, new byte[]{'E', 'T'});

        SecurityException ex = assertThrows(SecurityException.class, () ->
                DatabaseSnapshotServiceImpl.decrypt(truncatedFile, tempDir.resolve("out.txt"), "Password"));
        assertTrue(ex.getMessage().contains("Invalid encrypted database snapshot"));
    }

    @Test
    @DisplayName("exportCurrentDatabase: exports relational tables to SQLite file")
    void exportCurrentDatabase_success() throws Exception {
        Path sqlitePath = tempDir.resolve("snapshot.sqlite");

        int rows = snapshotService.exportCurrentDatabase(sqlitePath);

        assertTrue(rows >= 2);
        assertTrue(Files.exists(sqlitePath));
        assertTrue(Files.size(sqlitePath) > 0);
    }

    @Test
    @DisplayName("exportCurrentDatabase: excludes internal fb_* fallback metadata and flyway tables")
    void exportCurrentDatabase_excludesInternalFallbackAndFlywayTables() throws Exception {
        try (Connection conn = dataSource.getConnection(); Statement stmt = conn.createStatement()) {
            stmt.execute("CREATE TABLE fb_baseline (table_name VARCHAR(128) PRIMARY KEY, row_json TEXT)");
            stmt.execute("INSERT INTO fb_baseline VALUES ('users', '{}')");
            stmt.execute("CREATE TABLE fb_baseline_tables (table_name VARCHAR(128) PRIMARY KEY)");
            stmt.execute("INSERT INTO fb_baseline_tables VALUES ('users')");
            stmt.execute("CREATE TABLE fb_conflicts (id BIGINT PRIMARY KEY, table_name VARCHAR(128))");
            stmt.execute("INSERT INTO fb_conflicts VALUES (1, 'users')");
            stmt.execute("CREATE TABLE flyway_schema_history (installed_rank INT PRIMARY KEY)");
            stmt.execute("INSERT INTO flyway_schema_history VALUES (1)");
        }

        Path sqlitePath = tempDir.resolve("filtered_snapshot.sqlite");
        int rows = snapshotService.exportCurrentDatabase(sqlitePath);

        assertEquals(2, rows);

        Class.forName("org.sqlite.JDBC");
        Set<String> exportedTables = new HashSet<>();
        try (Connection sqConn = DriverManager.getConnection("jdbc:sqlite:" + sqlitePath.toAbsolutePath());
             Statement stmt = sqConn.createStatement();
             ResultSet rs = stmt.executeQuery("SELECT name FROM sqlite_master WHERE type = 'table'")) {
            while (rs.next()) {
                exportedTables.add(rs.getString("name").toLowerCase(java.util.Locale.ROOT));
            }
        }

        assertTrue(exportedTables.contains("users"));
        assertFalse(exportedTables.contains("fb_baseline"));
        assertFalse(exportedTables.contains("fb_baseline_tables"));
        assertFalse(exportedTables.contains("fb_conflicts"));
        assertFalse(exportedTables.contains("flyway_schema_history"));
    }

    @Test
    @DisplayName("exportCurrentDatabase: null path throws IllegalArgumentException")
    void exportCurrentDatabase_nullPath_throwsException() {
        assertThrows(IllegalArgumentException.class, () -> snapshotService.exportCurrentDatabase(null));
    }

    @Test
    @DisplayName("importIntoFallback: null, non-existent, or directory path throws IllegalArgumentException")
    void importIntoFallback_invalidPath_throwsException() {
        assertThrows(IllegalArgumentException.class, () -> snapshotService.importIntoFallback(null));
        Path nonExistent = tempDir.resolve("does_not_exist.sqlite");
        assertThrows(IllegalArgumentException.class, () -> snapshotService.importIntoFallback(nonExistent));
        assertThrows(IllegalArgumentException.class, () -> snapshotService.importIntoFallback(tempDir));
    }

    @Test
    @DisplayName("importIntoFallback: skips pre-existing fb_* tables in older snapshots and preserves local baseline")
    void importIntoFallback_skipsPreExistingFbTablesInSnapshot() throws Exception {
        Path sqlitePath = tempDir.resolve("legacy_with_fb.sqlite");
        Class.forName("org.sqlite.JDBC");
        try (Connection sqConn = DriverManager.getConnection("jdbc:sqlite:" + sqlitePath.toAbsolutePath());
             Statement stmt = sqConn.createStatement()) {
            stmt.execute("CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT, email TEXT)");
            stmt.execute("INSERT INTO users VALUES (1, 'Restored User', 'restored@example.com')");
            stmt.execute("CREATE TABLE fb_baseline (table_name TEXT PRIMARY KEY, row_json TEXT)");
            stmt.execute("INSERT INTO fb_baseline VALUES ('stale', '{\"stale\":true}')");
            stmt.execute("CREATE TABLE fb_conflicts (id INTEGER PRIMARY KEY, detail TEXT)");
            stmt.execute("INSERT INTO fb_conflicts VALUES (99, 'stale-conflict')");
        }

        Path fallbackDbPath = tempDir.resolve("fallback_fb_guard_db");
        String fallbackUrl = "jdbc:h2:file:" + fallbackDbPath.toAbsolutePath() + ";MODE=PostgreSQL";
        try (Connection h2Conn = DriverManager.getConnection(fallbackUrl, "sa", "");
             Statement stmt = h2Conn.createStatement()) {
            stmt.execute("CREATE TABLE users (id BIGINT PRIMARY KEY, name VARCHAR(255), email VARCHAR(255))");
            stmt.execute("CREATE TABLE fb_baseline (table_name VARCHAR(128) PRIMARY KEY, row_json TEXT)");
            stmt.execute("INSERT INTO fb_baseline VALUES ('local', 'keep-local-baseline')");
        }

        DatabaseSnapshotServiceImpl testService = new DatabaseSnapshotServiceImpl(dataSource, fallbackDbPath.toString(), FIXED_CLOCK);
        int imported = testService.importIntoFallback(sqlitePath);

        assertEquals(1, imported);

        try (Connection h2Conn = DriverManager.getConnection(fallbackUrl, "sa", "");
             Statement stmt = h2Conn.createStatement()) {
            try (ResultSet rs = stmt.executeQuery("SELECT table_name, row_json FROM fb_baseline")) {
                assertTrue(rs.next());
                assertEquals("local", rs.getString("table_name"));
                assertEquals("keep-local-baseline", rs.getString("row_json"));
                assertFalse(rs.next());
            }
            try (ResultSet rs = stmt.executeQuery(
                    "SELECT COUNT(*) FROM INFORMATION_SCHEMA.TABLES WHERE LOWER(TABLE_NAME) = 'fb_conflicts'")) {
                assertTrue(rs.next());
                assertEquals(0, rs.getInt(1));
            }
        }
    }

    @Test
    @DisplayName("encrypt: null, non-existent, or blank password arguments throw IllegalArgumentException")
    void encrypt_invalidArgs_throwsException() throws Exception {
        Path existing = tempDir.resolve("test_file.txt");
        Files.writeString(existing, "hello", StandardCharsets.UTF_8);
        Path nonExistent = tempDir.resolve("non_existent.txt");
        Path out = tempDir.resolve("out.enc");
        assertThrows(IllegalArgumentException.class, () -> DatabaseSnapshotServiceImpl.encrypt(null, out, "pass"));
        assertThrows(IllegalArgumentException.class, () -> DatabaseSnapshotServiceImpl.encrypt(existing, null, "pass"));
        assertThrows(IllegalArgumentException.class,
                () -> DatabaseSnapshotServiceImpl.encrypt(nonExistent, out, "pass"));
        assertThrows(IllegalArgumentException.class, () -> DatabaseSnapshotServiceImpl.encrypt(existing, out, "   "));
    }

    @Test
    @DisplayName("importIntoFallback: supplies defaults when target has NOT NULL role and created_at columns missing")
    void importIntoFallback_missingNotNullRoleAndTimestamp_succeedsWithDefaults() throws Exception {
        Path sqlitePath = tempDir.resolve("legacy.sqlite");
        Class.forName("org.sqlite.JDBC");
        try (Connection sqConn = DriverManager.getConnection("jdbc:sqlite:" + sqlitePath.toAbsolutePath());
             Statement stmt = sqConn.createStatement()) {
            stmt.execute("CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT, email TEXT)");
            stmt.execute("INSERT INTO users VALUES (1, 'Admin User', 'admin@test.com')");
            stmt.execute("INSERT INTO users VALUES (2, 'Normal User', 'member@example.com')");
        }

        Path fallbackDbPath = tempDir.resolve("fallback_test_db");
        String fallbackUrl = "jdbc:h2:file:" + fallbackDbPath.toAbsolutePath() + ";MODE=PostgreSQL";
        try (Connection h2Conn = DriverManager.getConnection(fallbackUrl, "sa", "");
             Statement stmt = h2Conn.createStatement()) {
            stmt.execute("CREATE TABLE users (id BIGINT PRIMARY KEY, name VARCHAR(255), email VARCHAR(255), role VARCHAR(20) NOT NULL, created_at VARCHAR(64) NOT NULL)");
        }

        DatabaseSnapshotServiceImpl testService = new DatabaseSnapshotServiceImpl(dataSource, fallbackDbPath.toString(), FIXED_CLOCK);
        ReflectionTestUtils.setField(testService, "adminEmail", "admin@test.com");
        int imported = testService.importIntoFallback(sqlitePath);
        assertEquals(2, imported);

        try (Connection h2Conn = DriverManager.getConnection(fallbackUrl, "sa", "");
             Statement stmt = h2Conn.createStatement();
             ResultSet rs = stmt.executeQuery("SELECT id, email, role, created_at FROM users ORDER BY id")) {
            assertTrue(rs.next());
            assertEquals("ROLE_SUPER_ADMIN", rs.getString("role"));
            assertEquals("2026-12-20T17:00", rs.getString("created_at"));
            assertTrue(rs.next());
            assertEquals("ROLE_USER", rs.getString("role"));
        }
    }

    @Test
    @DisplayName("importIntoFallback: blank adminEmail never promotes blank-email users to ROLE_SUPER_ADMIN")
    void importIntoFallback_blankAdminEmail_doesNotEscalateBlankEmailUser() throws Exception {
        Path sqlitePath = tempDir.resolve("legacy_blank_email.sqlite");
        Class.forName("org.sqlite.JDBC");
        try (Connection sqConn = DriverManager.getConnection("jdbc:sqlite:" + sqlitePath.toAbsolutePath());
             Statement stmt = sqConn.createStatement()) {
            stmt.execute("CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT, email TEXT)");
            stmt.execute("INSERT INTO users VALUES (1, 'Blank Email User', '   ')");
        }

        Path fallbackDbPath = tempDir.resolve("fallback_blank_email_db");
        String fallbackUrl = "jdbc:h2:file:" + fallbackDbPath.toAbsolutePath() + ";MODE=PostgreSQL";
        try (Connection h2Conn = DriverManager.getConnection(fallbackUrl, "sa", "");
             Statement stmt = h2Conn.createStatement()) {
            stmt.execute("CREATE TABLE users (id BIGINT PRIMARY KEY, name VARCHAR(255), email VARCHAR(255), role VARCHAR(20) NOT NULL)");
        }

        DatabaseSnapshotServiceImpl testService = new DatabaseSnapshotServiceImpl(dataSource, fallbackDbPath.toString(), FIXED_CLOCK);
        ReflectionTestUtils.setField(testService, "adminEmail", "");
        assertEquals(1, testService.importIntoFallback(sqlitePath));

        try (Connection h2Conn = DriverManager.getConnection(fallbackUrl, "sa", "");
             Statement stmt = h2Conn.createStatement();
             ResultSet rs = stmt.executeQuery("SELECT role FROM users WHERE id = 1")) {
            assertTrue(rs.next());
            assertEquals("ROLE_USER", rs.getString("role"));
        }
    }

    @Test
    @DisplayName("importIntoFallback: auto-creates H2 tables when importing into an empty cold-boot fallback database")
    void importIntoFallback_emptyH2ColdBoot_createsTablesAndImportsRows() throws Exception {
        Path sqlitePath = tempDir.resolve("coldboot_source.sqlite");
        Class.forName("org.sqlite.JDBC");
        try (Connection sqConn = DriverManager.getConnection("jdbc:sqlite:" + sqlitePath.toAbsolutePath());
             Statement stmt = sqConn.createStatement()) {
            stmt.execute("CREATE TABLE products (id INTEGER PRIMARY KEY, title TEXT, price REAL)");
            stmt.execute("INSERT INTO products VALUES (101, 'Mechanical Keyboard', 89.99)");
            stmt.execute("INSERT INTO products VALUES (102, 'Wireless Mouse', 49.50)");
        }

        Path emptyFallbackDb = tempDir.resolve("coldboot_fallback_db");
        DatabaseSnapshotServiceImpl testService = new DatabaseSnapshotServiceImpl(dataSource, emptyFallbackDb.toString(), FIXED_CLOCK);

        int imported = testService.importIntoFallback(sqlitePath);
        assertEquals(2, imported);

        String fallbackUrl = "jdbc:h2:file:" + emptyFallbackDb.toAbsolutePath() + ";MODE=PostgreSQL";
        try (Connection h2Conn = DriverManager.getConnection(fallbackUrl, "sa", "");
             Statement stmt = h2Conn.createStatement();
             ResultSet rs = stmt.executeQuery("SELECT id, title, price FROM products ORDER BY id")) {
            assertTrue(rs.next());
            assertEquals(101L, rs.getLong("id"));
            assertEquals("Mechanical Keyboard", rs.getString("title"));
            assertTrue(rs.next());
            assertEquals(102L, rs.getLong("id"));
            assertEquals("Wireless Mouse", rs.getString("title"));
            assertFalse(rs.next());
        }
    }

    @Test
    @DisplayName("decrypt: null, non-existent, or blank password arguments throw IllegalArgumentException")
    void decrypt_invalidArgs_throwsException() throws Exception {
        Path existing = tempDir.resolve("test_file.txt");
        Files.writeString(existing, "hello", StandardCharsets.UTF_8);
        Path nonExistent = tempDir.resolve("non_existent.enc");
        Path out = tempDir.resolve("out.txt");
        assertThrows(IllegalArgumentException.class, () -> DatabaseSnapshotServiceImpl.decrypt(null, out, "pass"));
        assertThrows(IllegalArgumentException.class, () -> DatabaseSnapshotServiceImpl.decrypt(existing, null, "pass"));
        assertThrows(IllegalArgumentException.class,
                () -> DatabaseSnapshotServiceImpl.decrypt(nonExistent, out, "pass"));
        assertThrows(IllegalArgumentException.class, () -> DatabaseSnapshotServiceImpl.decrypt(existing, out, "   "));
    }
}
