package com.example.expensetracker.domain.admin.service;

import com.example.expensetracker.domain.admin.config.MlRetrainingProperties;
import com.example.expensetracker.domain.admin.service.ml.MlRetrainingProcessRunner;
import com.example.expensetracker.domain.admin.service.ml.MlRetrainingProcessRunnerImpl;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.File;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class MlRetrainingProcessRunnerImplTest {

    private static final Clock FIXED_CLOCK =
            Clock.fixed(Instant.parse("2026-12-07T15:00:00Z"), ZoneOffset.UTC);

    @Test
    void allowsThresholdEvaluationWithoutHfTokenConfigured(@TempDir Path tempDir) throws Exception {
        Path mlJobsDir = tempDir.resolve("ml/jobs");
        Files.createDirectories(mlJobsDir);
        Path script = mlJobsDir.resolve("retrain.py");
        Files.writeString(script, """
                import json, os
                assert os.environ.get("EXPENSE_ML_FEEDBACK_URL") == "http://127.0.0.1:8080"
                assert os.environ.get("EXPENSE_ML_FEEDBACK_TOKEN") == "training-secret"
                print(json.dumps({
                    "status": "skipped",
                    "reason": "insufficient_new_feedback",
                    "feedback_count": 4,
                    "threshold": 500,
                }, indent=2))
                """);

        MlRetrainingProperties props = new MlRetrainingProperties(
                500, 30L, 2L, true, "", "org/model", "org/space", "https://example.test", "../artifacts/out");
        MlRetrainingProcessRunnerImpl runner =
                new MlRetrainingProcessRunnerImpl(new ObjectMapper(), props, FIXED_CLOCK);

        StringBuilder logs = new StringBuilder();
        MlRetrainingProcessRunner.RetrainingProcessResult result = runner.executeRetraining(
                new File("python3"),
                script.toFile(),
                8080,
                "training-secret",
                4L,
                logs
        );

        assertTrue(result.success(), logs.toString());
        assertEquals("SKIPPED_INSUFFICIENT_FEEDBACK", result.status());
        assertEquals(4L, result.feedbackCount());
    }

    @Test
    void rejectsBlankTrainingTokenBeforeSpawningProcess(@TempDir Path tempDir) {
        MlRetrainingProperties props = new MlRetrainingProperties(
                500, 30L, 2L, true, "", "org/model", "org/space", "https://example.test", "../artifacts/out");
        MlRetrainingProcessRunnerImpl runner =
                new MlRetrainingProcessRunnerImpl(new ObjectMapper(), props, FIXED_CLOCK);

        StringBuilder logs = new StringBuilder();
        MlRetrainingProcessRunner.RetrainingProcessResult result = runner.executeRetraining(
                new File("python3"),
                tempDir.resolve("retrain.py").toFile(),
                8080,
                " ",
                0L,
                logs
        );

        assertFalse(result.success());
        assertEquals("FAILED_CONFIGURATION", result.status());
        assertTrue(logs.toString().contains("ML_FEEDBACK_TOKEN is not configured."));
    }
}
