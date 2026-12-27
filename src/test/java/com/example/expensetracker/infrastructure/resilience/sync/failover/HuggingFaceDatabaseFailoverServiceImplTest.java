package com.example.expensetracker.infrastructure.resilience.sync.failover;


import com.example.expensetracker.infrastructure.resilience.sync.hf.HfDatabaseProperties;
import com.example.expensetracker.infrastructure.resilience.snapshot.DatabaseSnapshotService;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.Statement;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

@DisplayName("HuggingFaceDatabaseFailoverServiceImpl")
class HuggingFaceDatabaseFailoverServiceImplTest {

    private static final Clock FIXED_CLOCK = Clock.fixed(Instant.parse("2026-12-20T12:00:00Z"), ZoneOffset.UTC);

    @Test
    @DisplayName("rejects null snapshotService and reports unconfigured diagnostics cleanly")
    void rejectsNullSnapshotServiceAndReportsUnconfiguredDiagnostics() {
        assertThatThrownBy(() -> new HuggingFaceDatabaseFailoverServiceImpl(null))
                .isInstanceOf(NullPointerException.class);

        DatabaseSnapshotService snapshotService = mock(DatabaseSnapshotService.class);
        HuggingFaceDatabaseFailoverServiceImpl service =
                new HuggingFaceDatabaseFailoverServiceImpl(snapshotService, null, null, null, FIXED_CLOCK);

        assertThat(service.backupCurrentDatabase()).isFalse();
        Map<String, Object> diagnostics = service.getDiagnostics();
        assertThat(diagnostics.get("isConfigured")).isEqualTo(false);
        assertThat(diagnostics.get("lastAttemptAt")).isEqualTo("never");
        assertThat(String.valueOf(diagnostics.get("statusMessage"))).contains("HF_TOKEN");
    }

    @Test
    @DisplayName("skips backup when export returns 0 rows so existing snapshot is never overwritten")
    void skipsZeroRowExport() throws Exception {
        DatabaseSnapshotService snapshotService = mock(DatabaseSnapshotService.class);
        when(snapshotService.exportCurrentDatabase(any(Path.class))).thenReturn(0);
        HfDatabaseProperties props = new HfDatabaseProperties(
                "hf_test_secret_token", "user/space", "snapshot.enc", "space",
                "super-secret-backup-key", 30, 30, "app_notifications");

        HuggingFaceDatabaseFailoverServiceImpl service =
                new HuggingFaceDatabaseFailoverServiceImpl(snapshotService, null, null, props, FIXED_CLOCK);

        assertThat(service.backupCurrentDatabase()).isFalse();
        assertThat(service.getDiagnostics().get("lastAttemptAt")).isEqualTo("2026-12-20T12:00:00Z");
        assertThat(String.valueOf(service.getDiagnostics().get("lastError"))).contains("0 rows");
    }

    @Test
    @DisplayName("summarize redacts HF token, encryption key, and strips CRLF control characters")
    void summarizeRedactsSecretsAndSanitizesControlChars() {
        DatabaseSnapshotService snapshotService = mock(DatabaseSnapshotService.class);
        HfDatabaseProperties props = new HfDatabaseProperties(
                "hf_live_secret_12345", "user/space", "snapshot.enc", "space",
                "backup_key_99999", 30, 30, "");
        HuggingFaceDatabaseFailoverServiceImpl service =
                new HuggingFaceDatabaseFailoverServiceImpl(snapshotService, null, null, props, FIXED_CLOCK);

        String summary = service.summarize(
                new RuntimeException("Upload failed with hf_live_secret_12345\r\nand key backup_key_99999"));

        assertThat(summary)
                .doesNotContain("hf_live_secret_12345")
                .doesNotContain("backup_key_99999")
                .doesNotContain("\r")
                .doesNotContain("\n")
                .contains("[REDACTED]");
    }

    @Test
    @DisplayName("isTransientTokenDiagnosis treats network failures, interruptions, and 429/5xx as non-cacheable")
    void isTransientTokenDiagnosisClassifiesTransientAndStableResponses() {
        assertThat(HuggingFaceDatabaseFailoverServiceImpl.isTransientTokenDiagnosis(
                "Failed to verify HF_TOKEN with Hugging Face API: connect timed out")).isTrue();
        assertThat(HuggingFaceDatabaseFailoverServiceImpl.isTransientTokenDiagnosis(
                "Failed to verify HF_TOKEN with Hugging Face API: interrupted")).isTrue();
        assertThat(HuggingFaceDatabaseFailoverServiceImpl.isTransientTokenDiagnosis(
                "Hugging Face whoami returned HTTP 503")).isTrue();
        assertThat(HuggingFaceDatabaseFailoverServiceImpl.isTransientTokenDiagnosis(
                "Hugging Face whoami returned HTTP 429")).isTrue();

        assertThat(HuggingFaceDatabaseFailoverServiceImpl.isTransientTokenDiagnosis(
                "HF_TOKEN is VALID with WRITE scope.")).isFalse();
        assertThat(HuggingFaceDatabaseFailoverServiceImpl.isTransientTokenDiagnosis(
                "HF_TOKEN is INVALID or EXPIRED (HTTP 401).")).isFalse();
    }

    @Test
    @DisplayName("buildDownloadCandidates falls back to legacy Space repo when dataset repo is configured")
    void buildDownloadCandidatesIncludesSpaceFallbackWithoutDuplicates() {
        List<HuggingFaceDatabaseFailoverServiceImpl.RepoTarget> datasetWithLegacy =
                HuggingFaceDatabaseFailoverServiceImpl.buildDownloadCandidates(
                        "dataset", "Yoge-2004/expense-tracker-db-snapshots", "Yoge-2004/expense-tracker-backend");
        assertThat(datasetWithLegacy).containsExactly(
                new HuggingFaceDatabaseFailoverServiceImpl.RepoTarget("dataset", "Yoge-2004/expense-tracker-db-snapshots", true),
                new HuggingFaceDatabaseFailoverServiceImpl.RepoTarget("space", "Yoge-2004/expense-tracker-backend", false),
                new HuggingFaceDatabaseFailoverServiceImpl.RepoTarget("space", "Yoge-2004/expense-tracker-db-snapshots", false));

        List<HuggingFaceDatabaseFailoverServiceImpl.RepoTarget> datasetMatchingLegacy =
                HuggingFaceDatabaseFailoverServiceImpl.buildDownloadCandidates(
                        "dataset", "Yoge-2004/expense-tracker-backend", "Yoge-2004/expense-tracker-backend");
        assertThat(datasetMatchingLegacy).containsExactly(
                new HuggingFaceDatabaseFailoverServiceImpl.RepoTarget("dataset", "Yoge-2004/expense-tracker-backend", true),
                new HuggingFaceDatabaseFailoverServiceImpl.RepoTarget("space", "Yoge-2004/expense-tracker-backend", false));

        List<HuggingFaceDatabaseFailoverServiceImpl.RepoTarget> spaceMatchingLegacy =
                HuggingFaceDatabaseFailoverServiceImpl.buildDownloadCandidates(
                        "space", "Yoge-2004/expense-tracker-backend", "Yoge-2004/expense-tracker-backend");
        assertThat(spaceMatchingLegacy).containsExactly(
                new HuggingFaceDatabaseFailoverServiceImpl.RepoTarget("space", "Yoge-2004/expense-tracker-backend", true));

        DatabaseSnapshotService snapshotService = mock(DatabaseSnapshotService.class);
        HuggingFaceDatabaseFailoverServiceImpl unconfigured =
                new HuggingFaceDatabaseFailoverServiceImpl(snapshotService, null, null, null, FIXED_CLOCK);
        assertThat(unconfigured.restoreFromHuggingFace()).isFalse();
        assertThat(String.valueOf(unconfigured.getDiagnostics().get("lastError"))).contains("not configured");
    }

    @Test
    @DisplayName("contentHash is invariant to column creation order, row order, and excluded volatile tables")
    void contentHashIsColumnOrderAndVolatileTableInvariant(@TempDir Path tempDir) throws Exception {
        Path db1 = tempDir.resolve("db1.sqlite");
        Path db2 = tempDir.resolve("db2.sqlite");

        try (Connection c1 = DriverManager.getConnection("jdbc:sqlite:" + db1.toAbsolutePath());
             Statement s1 = c1.createStatement()) {
            s1.execute("CREATE TABLE expenses (id INTEGER, amount TEXT, note TEXT)");
            s1.execute("INSERT INTO expenses VALUES (2, '50.00', 'Coffee'), (1, '100.00', 'Groceries')");
            s1.execute("CREATE TABLE app_notifications (id INTEGER, msg TEXT)");
            s1.execute("INSERT INTO app_notifications VALUES (1, 'hello')");
        }

        try (Connection c2 = DriverManager.getConnection("jdbc:sqlite:" + db2.toAbsolutePath());
             Statement s2 = c2.createStatement()) {
            s2.execute("CREATE TABLE expenses (note TEXT, id INTEGER, amount TEXT)");
            s2.execute("INSERT INTO expenses VALUES ('Groceries', 1, '100.00'), ('Coffee', 2, '50.00')");
            s2.execute("CREATE TABLE app_notifications (id INTEGER, msg TEXT)");
            s2.execute("INSERT INTO app_notifications VALUES (99, 'different volatile row')");
        }

        String hash1 = HuggingFaceDatabaseFailoverServiceImpl.contentHash(db1, Set.of("app_notifications"));
        String hash2 = HuggingFaceDatabaseFailoverServiceImpl.contentHash(db2, Set.of("app_notifications"));
        assertThat(hash1).isEqualTo(hash2).hasSize(64);

        Path shaFile = tempDir.resolve("sample.txt");
        Files.writeString(shaFile, "abc", StandardCharsets.UTF_8);
        assertThat(HuggingFaceDatabaseFailoverServiceImpl.computeSha256(shaFile))
                .isEqualTo("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    }
}
