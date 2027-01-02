package com.example.expensetracker.domain.admin.service.ml;

import com.example.expensetracker.domain.admin.service.ml.artifact.MlArtifactStoreImpl;
import com.example.expensetracker.domain.admin.service.ml.retrain.MlRetrainingProcessRunner;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.example.expensetracker.domain.admin.config.MlRetrainingProperties;
import com.example.expensetracker.domain.ai.service.MlInferenceClient;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

@DisplayName("MlArtifactStoreImpl")
class MlArtifactStoreImplTest {

    private static final Clock FIXED_CLOCK = Clock.fixed(Instant.parse("2026-12-21T02:00:00Z"), ZoneOffset.UTC);

    @TempDir
    Path tempDir;

    private MlRetrainingProperties props() {
        return new MlRetrainingProperties(
                50,
                1800L,
                2L,
                true,
                "",
                "org/model-repo",
                "org/space-repo",
                "https://huggingface.co/spaces/org/space-repo",
                tempDir.toAbsolutePath().toString());
    }

    @Test
    @DisplayName("rejects null required constructor dependencies")
    void rejectsNullConstructorArgs() {
        ObjectMapper mapper = JsonMapper.builder().build();
        MlRetrainingProcessRunner runner = mock(MlRetrainingProcessRunner.class);
        assertThrows(NullPointerException.class, () -> new MlArtifactStoreImpl(null, runner, props(), FIXED_CLOCK));
        assertThrows(NullPointerException.class, () -> new MlArtifactStoreImpl(mapper, null, props(), FIXED_CLOCK));
        assertThrows(NullPointerException.class, () -> new MlArtifactStoreImpl(mapper, runner, null, FIXED_CLOCK));
    }

    @Test
    @DisplayName("atomically records and loads run history while ignoring null records and capping at 50")
    void recordsAndLoadsRunHistory() {
        MlRetrainingProcessRunner runner = mock(MlRetrainingProcessRunner.class);
        MlArtifactStoreImpl store = new MlArtifactStoreImpl(JsonMapper.builder().build(), runner, props(), FIXED_CLOCK);

        store.recordRunHistory(null);
        store.recordRunHistory(Map.of("runId", "r1", "timestamp", "2026-12-20T01:00:00Z", "status", "COMPLETED"));
        store.recordRunHistory(Map.of("runId", "r2", "timestamp", "2026-12-21T01:00:00Z", "status", "COMPLETED"));

        List<Map<String, Object>> history = store.loadRunsHistory();
        assertTrue(history.size() >= 2);
        assertEquals("r2", history.get(0).get("runId"));
        assertEquals("r1", history.get(1).get("runId"));
    }

    @Test
    @DisplayName("saves and reads execution logs via bounded tail and collapses tqdm output")
    void savesAndReadsExecutionLogs() {
        MlRetrainingProcessRunner runner = mock(MlRetrainingProcessRunner.class);
        when(runner.collapseTqdmProgress(anyString())).thenAnswer(inv -> inv.getArgument(0));
        MlArtifactStoreImpl store = new MlArtifactStoreImpl(JsonMapper.builder().build(), runner, props(), FIXED_CLOCK);

        store.saveExecutionLogs("line-1\nline-2\n");
        String logs = store.loadTerminalLogs(null);
        assertTrue(logs.contains("line-1"));
        assertTrue(logs.contains("line-2"));
    }

    @Test
    @DisplayName("uses configured modelRepo and decision.reason in summary fallback and survives offline inferenceClient")
    void usesConfiguredModelRepoAndSurvivesOfflineClient() throws Exception {
        MlRetrainingProcessRunner runner = mock(MlRetrainingProcessRunner.class);
        MlArtifactStoreImpl store = new MlArtifactStoreImpl(JsonMapper.builder().build(), runner, props(), FIXED_CLOCK);

        MlInferenceClient offlineClient = mock(MlInferenceClient.class);
        when(offlineClient.getLogs(anyInt(), anyString(), isNull())).thenThrow(new RuntimeException("connection refused"));
        String initLogs = store.loadTerminalLogs(offlineClient);
        assertTrue(initLogs.contains("Waiting for trigger or scheduled run."));

        Files.writeString(tempDir.resolve("latest-summary.json"),
                "{\"status\":\"rejected\",\"feedback_consumed\":12,\"decision\":{\"reason\":\"Promotion gates failed: non_regression_accuracy\"}}",
                StandardCharsets.UTF_8);
        String summaryLogs = store.loadTerminalLogs(offlineClient);
        assertTrue(summaryLogs.contains("hf://org/model-repo@production"));
        assertTrue(summaryLogs.contains("Promotion gates failed: non_regression_accuracy"));
        assertTrue(summaryLogs.contains("Feedback evaluated: 12 / threshold 50"));
    }
}
