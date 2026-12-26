package com.example.expensetracker.infrastructure.resilience.sync;

import com.example.expensetracker.infrastructure.resilience.fallback.FallbackRecoveryCoordinator;
import com.example.expensetracker.infrastructure.resilience.snapshot.DatabaseSnapshotService;

import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.Statement;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/** Guards and hardening regressions for HuggingFaceDatabaseFailoverServiceImpl and HfDatabaseProperties. */
class HuggingFaceBackupGuardTest {

    private static final Instant FIXED_INSTANT = Instant.parse("2026-12-20T18:00:00Z");
    private static final Clock FIXED_CLOCK = Clock.fixed(FIXED_INSTANT, ZoneOffset.UTC);

    @Test
    void aMuchSmallerExportDoesNotReplaceTheStoredSnapshot() throws Exception {
        DatabaseSnapshotService snapshots = mock(DatabaseSnapshotService.class);
        when(snapshots.exportCurrentDatabase(any(Path.class))).thenReturn(840);

        HuggingFaceDatabaseFailoverServiceImpl service = new HuggingFaceDatabaseFailoverServiceImpl(snapshots);
        ReflectionTestUtils.setField(service, "token", "hf_test_token");
        ReflectionTestUtils.setField(service, "space", "owner/space");
        ReflectionTestUtils.setField(service, "encryptionKey", "test-key");
        ReflectionTestUtils.setField(service, "path", "database/expense_tracker.sqlite.enc");
        ReflectionTestUtils.setField(service, "knownSnapshotRows", 1_800);

        boolean pushed = service.backupCurrentDatabase();

        assertFalse(pushed);
        verify(snapshots).exportCurrentDatabase(any(Path.class));
        verifyNoMoreInteractions(snapshots);
        String lastError = (String) ReflectionTestUtils.getField(service, "lastError");
        assertTrue(lastError != null && lastError.contains("840") && lastError.contains("1800"), lastError);
    }

    @Test
    void propertiesRedactSecretsClampBoundsAndValidateRepoType() {
        HfDatabaseProperties props = new HfDatabaseProperties(
                "hf_secret_123", "owner/space", null, "INVALID", "enc_secret_456", 999, 999_999, null);

        assertEquals("space", props.repoType());
        assertEquals(100, props.maxShrinkPercent());
        assertEquals(10_080, props.minCommitIntervalMinutes());
        String rendered = props.toString();
        assertFalse(rendered.contains("hf_secret_123"));
        assertFalse(rendered.contains("enc_secret_456"));
        assertTrue(rendered.contains("token=[REDACTED]"));
        assertTrue(rendered.contains("encryptionKey=[REDACTED]"));
    }

    @Test
    void backupSkipsWhenUnconfiguredOrZeroRowsOrUnmergedFallback() throws Exception {
        DatabaseSnapshotService snapshots = mock(DatabaseSnapshotService.class);
        HuggingFaceDatabaseFailoverServiceImpl unconfigured = new HuggingFaceDatabaseFailoverServiceImpl(snapshots);
        assertFalse(unconfigured.backupCurrentDatabase());
        Map<String, Object> diag = unconfigured.getDiagnostics();
        assertEquals(false, diag.get("isConfigured"));
        assertTrue(String.valueOf(diag.get("statusMessage")).contains("HF_TOKEN"));

        FallbackRecoveryCoordinator coordinator = mock(FallbackRecoveryCoordinator.class);
        when(coordinator.safeToOverwriteSnapshot()).thenReturn(false);
        HfDatabaseProperties props = new HfDatabaseProperties(
                "hf_tok", "owner/space", "db.enc", "space", "enc_key", 30, 30, null);
        HuggingFaceDatabaseFailoverServiceImpl blocked =
                new HuggingFaceDatabaseFailoverServiceImpl(snapshots, coordinator, null, props, FIXED_CLOCK);
        assertFalse(blocked.backupCurrentDatabase());
        verifyNoInteractions(snapshots);

        when(coordinator.safeToOverwriteSnapshot()).thenReturn(true);
        when(snapshots.exportCurrentDatabase(any(Path.class))).thenReturn(0);
        assertFalse(blocked.backupCurrentDatabase());
        String lastError = (String) ReflectionTestUtils.getField(blocked, "lastError");
        assertTrue(lastError != null && lastError.contains("0 rows"));
    }

    @Test
    void backupRedactsSecretsInLastErrorWhenExportThrows() throws Exception {
        DatabaseSnapshotService snapshots = mock(DatabaseSnapshotService.class);
        when(snapshots.exportCurrentDatabase(any(Path.class)))
                .thenThrow(new RuntimeException("Upload failed with hf_secret_tok and key_secret_999\nline2"));

        HfDatabaseProperties props = new HfDatabaseProperties(
                "hf_secret_tok", "owner/space", "db.enc", "space", "key_secret_999", 30, 30, null);
        HuggingFaceDatabaseFailoverServiceImpl service =
                new HuggingFaceDatabaseFailoverServiceImpl(snapshots, null, null, props, FIXED_CLOCK);

        assertFalse(service.backupCurrentDatabase());
        String lastError = (String) ReflectionTestUtils.getField(service, "lastError");
        assertNotNull(lastError);
        assertFalse(lastError.contains("hf_secret_tok"));
        assertFalse(lastError.contains("key_secret_999"));
        assertFalse(lastError.contains("\n"));
        assertTrue(lastError.contains("[REDACTED]"));
    }

    @Test
    void backupDefersWithinMinCommitIntervalAndClearsStaleError() throws Exception {
        DatabaseSnapshotService snapshots = mock(DatabaseSnapshotService.class);
        when(snapshots.exportCurrentDatabase(any(Path.class))).thenAnswer(inv -> {
            Path target = inv.getArgument(0);
            Class.forName("org.sqlite.JDBC");
            try (Connection c = DriverManager.getConnection("jdbc:sqlite:" + target.toAbsolutePath());
                 Statement s = c.createStatement()) {
                s.execute("CREATE TABLE items (id INTEGER PRIMARY KEY, name TEXT)");
                s.execute("INSERT INTO items VALUES (1, 'coffee')");
            }
            return 1;
        });

        HfDatabaseProperties props = new HfDatabaseProperties(
                "hf_tok", "owner/space", "db.enc", "space", "enc_key", 30, 30, null);
        HuggingFaceDatabaseFailoverServiceImpl service =
                new HuggingFaceDatabaseFailoverServiceImpl(snapshots, null, null, props, FIXED_CLOCK);
        ReflectionTestUtils.setField(service, "lastUploadAt", FIXED_INSTANT.minusSeconds(600));
        ReflectionTestUtils.setField(service, "lastError", "stale transient error");

        assertFalse(service.backupCurrentDatabase());
        assertNull(ReflectionTestUtils.getField(service, "lastError"));
    }

    @Test
    void createSecureTempFileCreatesRegularFileInsideFailoverTempDir() throws Exception {
        Path tmp = HuggingFaceDatabaseFailoverServiceImpl.createSecureTempFile(".sqlite");
        try {
            assertTrue(Files.isRegularFile(tmp));
            assertTrue(tmp.getParent().getFileName().toString().equals("expense-tracker-failover"));
        } finally {
            Files.deleteIfExists(tmp);
        }
    }
}
