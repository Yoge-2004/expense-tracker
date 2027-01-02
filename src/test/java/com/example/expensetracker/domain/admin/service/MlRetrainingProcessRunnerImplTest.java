package com.example.expensetracker.domain.admin.service;

import com.example.expensetracker.domain.admin.config.MlRetrainingProperties;
import com.example.expensetracker.domain.admin.service.ml.retrain.MlRetrainingProcessRunner;
import com.example.expensetracker.domain.admin.service.ml.retrain.MlRetrainingProcessRunnerImpl;
import tools.jackson.databind.json.JsonMapper;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.File;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.HashMap;
import java.util.Map;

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
                assert os.environ.get("PYTHONUNBUFFERED") == "1"
                assert os.environ.get("EXPENSE_ML_SKIP_SPACE_RESTART") == "1"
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
                new MlRetrainingProcessRunnerImpl(JsonMapper.builder().build(), props, FIXED_CLOCK);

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
                new MlRetrainingProcessRunnerImpl(JsonMapper.builder().build(), props, FIXED_CLOCK);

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

    @Test
    void rejectsMissingScriptAndInvalidServerPort(@TempDir Path tempDir) throws Exception {
        MlRetrainingProperties props = new MlRetrainingProperties(
                500, 30L, 2L, true, "", "org/model", "org/space", "https://example.test", "../artifacts/out");
        MlRetrainingProcessRunnerImpl runner =
                new MlRetrainingProcessRunnerImpl(JsonMapper.builder().build(), props, FIXED_CLOCK);

        StringBuilder logs = new StringBuilder();
        MlRetrainingProcessRunner.RetrainingProcessResult missingScript = runner.executeRetraining(
                new File("python3"),
                tempDir.resolve("does-not-exist.py").toFile(),
                8080,
                "token-123",
                0L,
                logs
        );
        assertFalse(missingScript.success());
        assertEquals("FAILED_CONFIGURATION", missingScript.status());

        Path script = tempDir.resolve("retrain.py");
        Files.writeString(script, "print('ok')");
        MlRetrainingProcessRunner.RetrainingProcessResult badPort = runner.executeRetraining(
                new File("python3"),
                script.toFile(),
                70000,
                "token-123",
                0L,
                logs
        );
        assertFalse(badPort.success());
        assertEquals("FAILED_CONFIGURATION", badPort.status());
    }

    @Test
    void redactsSecretsInLogsAndHandlesPromotedAndRejectedAndNonZeroExit(@TempDir Path tempDir) throws Exception {
        Path mlJobsDir = tempDir.resolve("ml/jobs");
        Files.createDirectories(mlJobsDir);
        Path script = mlJobsDir.resolve("retrain.py");
        Files.writeString(script, """
                import json, os
                print("token=" + os.environ["EXPENSE_ML_FEEDBACK_TOKEN"] + " hf=" + os.environ["HF_TOKEN"])
                print(json.dumps({
                    "status": "promoted",
                    "candidate_revision": "v20270102",
                    "feedback_consumed": 512,
                    "decision": {"promote": True, "reason": "Candidate passed all promotion gates (acc=0.9940 vs prod=0.9930)"}
                }))
                """);

        MlRetrainingProperties props = new MlRetrainingProperties(
                500, 30L, 2L, true, "hf_super_secret_token", "org/model", "org/space", "https://example.test", "../artifacts/out");
        MlRetrainingProcessRunnerImpl runner =
                new MlRetrainingProcessRunnerImpl(JsonMapper.builder().build(), props, FIXED_CLOCK);

        StringBuilder logs = new StringBuilder();
        MlRetrainingProcessRunner.RetrainingProcessResult promoted = runner.executeRetraining(
                new File("python3"), script.toFile(), 8080, "train_secret_999", 10L, logs);

        assertTrue(promoted.success(), logs.toString());
        assertEquals("COMPLETED_PROMOTED", promoted.status());
        assertEquals(512L, promoted.feedbackCount());
        assertTrue(promoted.runMessage().contains("v20270102"));
        assertTrue(promoted.runMessage().contains("acc=0.9940 vs prod=0.9930"));
        assertFalse(logs.toString().contains("train_secret_999"));
        assertFalse(logs.toString().contains("hf_super_secret_token"));
        assertTrue(logs.toString().contains("[REDACTED]"));

        Files.writeString(script, """
                import json
                print(json.dumps({
                    "status": "rejected",
                    "candidate_revision": "v20270103",
                    "feedback_count": 600,
                    "decision": {"promote": False, "reason": "Promotion gates failed: non_regression_accuracy"}
                }))
                """);
        MlRetrainingProcessRunner.RetrainingProcessResult rejected = runner.executeRetraining(
                new File("python3"), script.toFile(), 8080, "train_secret_999", 10L, new StringBuilder());
        assertTrue(rejected.success());
        assertEquals("REJECTED_VALIDATION", rejected.status());
        assertEquals(600L, rejected.feedbackCount());
        assertTrue(rejected.runMessage().contains("v20270103"));
        assertTrue(rejected.runMessage().contains("non_regression_accuracy"));

        Files.writeString(script, "import sys\nprint('RuntimeError: boom')\nsys.exit(2)\n");
        MlRetrainingProcessRunner.RetrainingProcessResult failed = runner.executeRetraining(
                new File("python3"), script.toFile(), 8080, "train_secret_999", 10L, new StringBuilder());
        assertFalse(failed.success());
        assertEquals("FAILED_EXIT_2", failed.status());
        assertTrue(failed.runMessage().contains("RuntimeError: boom"));
    }

    @Test
    void terminatesTimedOutProcessCleanly(@TempDir Path tempDir) throws Exception {
        Path mlJobsDir = tempDir.resolve("ml/jobs");
        Files.createDirectories(mlJobsDir);
        Path script = mlJobsDir.resolve("retrain.py");
        Files.writeString(script, "import time\ntime.sleep(10)\n");

        MlRetrainingProperties props = new MlRetrainingProperties(
                500, 1L, 1L, true, "", "org/model", "org/space", "https://example.test", "../artifacts/out");
        MlRetrainingProcessRunnerImpl runner =
                new MlRetrainingProcessRunnerImpl(JsonMapper.builder().build(), props, FIXED_CLOCK);

        StringBuilder logs = new StringBuilder();
        MlRetrainingProcessRunner.RetrainingProcessResult result = runner.executeRetraining(
                new File("python3"), script.toFile(), 8080, "token-timeout", 7L, logs);

        assertFalse(result.success());
        assertEquals("TIMED_OUT", result.status());
        assertEquals(7L, result.feedbackCount());
        assertTrue(logs.toString().contains("timed out after 1s"));
    }

    @Test
    void propertiesClampUpperBoundsAndRedactHfTokenInToString() {
        MlRetrainingProperties props = new MlRetrainingProperties(
                9_999_999, Long.MAX_VALUE, Long.MAX_VALUE, null, "hf_secret_abc", null, null, null, null);

        assertEquals(1_000_000, props.feedbackThreshold());
        assertEquals(86_400L, props.timeoutSeconds());
        assertEquals(60L, props.terminationGraceSeconds());
        assertTrue(props.noTransformer());
        assertFalse(props.toString().contains("hf_secret_abc"));
        assertTrue(props.toString().contains("hfToken=[REDACTED]"));
    }

    @Test
    void scrubSensitiveEnvironmentRemovesBackendSecretsWhilePreservingMlAndSystemVars() {
        Map<String, String> env = new HashMap<>();
        env.put("PATH", "/usr/bin");
        env.put("HOME", "/home/app");
        env.put("HF_TOKEN", "hf_keep");
        env.put("EXPENSE_ML_CONFIG", "/tmp/config.yaml");
        env.put("JWT_SECRET", "jwt-secret");
        env.put("SPRING_DATASOURCE_PASSWORD", "db-pass");
        env.put("ADMIN_BOOTSTRAP_PASSWORD", "admin-pass");
        env.put("CUSTOM_API_KEY", "api-key");

        MlRetrainingProcessRunnerImpl.scrubSensitiveEnvironment(env);

        assertEquals("/usr/bin", env.get("PATH"));
        assertEquals("/home/app", env.get("HOME"));
        assertEquals("hf_keep", env.get("HF_TOKEN"));
        assertEquals("/tmp/config.yaml", env.get("EXPENSE_ML_CONFIG"));
        assertFalse(env.containsKey("JWT_SECRET"));
        assertFalse(env.containsKey("SPRING_DATASOURCE_PASSWORD"));
        assertFalse(env.containsKey("ADMIN_BOOTSTRAP_PASSWORD"));
        assertFalse(env.containsKey("CUSTOM_API_KEY"));
    }

    @Test
    void collapsesTqdmProgressLines() {
        String raw = "Starting\n10%|#   | 1/10 [00:01<00:09, 1.0it/s]\n50%|#####| 5/10 [00:05<00:05, 1.0it/s]\nDone";
        String collapsed = MlRetrainingProcessRunnerImpl.collapseTqdm(raw);
        assertEquals("Starting\n50%|#####| 5/10 [00:05<00:05, 1.0it/s]\nDone", collapsed);
    }
}
