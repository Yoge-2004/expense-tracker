package com.example.expensetracker.domain.admin.service.ml.retrain;

import com.example.expensetracker.domain.admin.service.ml.retrain.MlRetrainingProcessRunner.RetrainingProcessResult;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import com.example.expensetracker.domain.admin.config.MlRetrainingProperties;
import tools.jackson.databind.ObjectMapper;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.locks.ReentrantLock;
import lombok.extern.slf4j.Slf4j;

/**
 * Package-private remote ML retraining dispatcher supporting GitHub Actions workflow_dispatch
 * and Hugging Face Hub jobs (SRP extraction from {@link MlRetrainingProcessRunnerImpl}).
 */
@Slf4j
final class MlRemoteRetrainingDispatcher {

    private final ObjectMapper objectMapper;
    private final MlRetrainingProperties properties;
    private final Clock clock;

    MlRemoteRetrainingDispatcher(ObjectMapper objectMapper, MlRetrainingProperties properties, Clock clock) {
        this.objectMapper = objectMapper;
        this.properties = properties;
        this.clock = clock;
    }

    public boolean canDispatchRemoteRetraining() {
        return !resolveGithubRetrainToken().isBlank() || !resolveEffectiveHfToken().isBlank();
    }

    public RetrainingProcessResult dispatchRemoteRetraining(
            String trainingToken,
            long initialFeedbackCount,
            boolean forceRetrain,
            StringBuilder executionLogs
    ) {
        ReentrantLock logLock = new ReentrantLock();
        String ghToken = resolveGithubRetrainToken();
        String hfToken = resolveEffectiveHfToken();
        List<String> secrets = new ArrayList<>(3);
        if (trainingToken != null && !trainingToken.isBlank()) secrets.add(trainingToken);
        if (!ghToken.isBlank()) secrets.add(ghToken);
        if (!hfToken.isBlank()) secrets.add(hfToken);

        if (!ghToken.isBlank()) {
            return dispatchGithubWorkflow(ghToken, forceRetrain, initialFeedbackCount, executionLogs, logLock, secrets);
        }
        if (!hfToken.isBlank()) {
            return dispatchHuggingFaceJob(hfToken, trainingToken, forceRetrain, initialFeedbackCount, executionLogs, logLock, secrets);
        }
        return configurationFailure(executionLogs, logLock,
                "Neither GITHUB_RETRAIN_TOKEN nor HF_TOKEN is configured for remote retraining.");
    }

    private RetrainingProcessResult dispatchGithubWorkflow(
            String ghToken,
            boolean forceRetrain,
            long initialFeedbackCount,
            StringBuilder executionLogs,
            ReentrantLock logLock,
            List<String> secrets
    ) {
        String repo = System.getenv().getOrDefault("ML_RETRAINING_GITHUB_REPO", "Yoge-2004/expense-tracker").trim();
        String ref = System.getenv().getOrDefault("ML_RETRAINING_GITHUB_REF", "main").trim();
        String url = "https://api.github.com/repos/" + repo + "/actions/workflows/ml-retrain.yml/dispatches";
        try (HttpClient client = HttpClient.newBuilder()
                .followRedirects(HttpClient.Redirect.NEVER)
                .connectTimeout(Duration.ofSeconds(10))
                .build()) {
            Map<String, Object> body = Map.of(
                    "ref", ref,
                    "inputs", Map.of(
                            "force_retrain", String.valueOf(forceRetrain),
                            "no_transformer", String.valueOf(properties.noTransformer())
                    )
            );
            String json = objectMapper.writeValueAsString(body);
            HttpRequest req = HttpRequest.newBuilder()
                    .uri(URI.create(url))
                    .timeout(Duration.ofSeconds(20))
                    .header("Accept", "application/vnd.github+json")
                    .header("Authorization", "Bearer " + ghToken)
                    .header("Content-Type", "application/json")
                    .header("X-GitHub-Api-Version", "2022-11-28")
                    .POST(HttpRequest.BodyPublishers.ofString(json, StandardCharsets.UTF_8))
                    .build();
            HttpResponse<String> resp = client.send(req, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            if (resp.statusCode() == 204 || (resp.statusCode() >= 200 && resp.statusCode() < 300)) {
                MlRetrainingProcessRunnerImpl.appendLog(executionLogs, logLock, "[" + Instant.now(clock)
                        + "] [INFO] [RemoteDispatch] Triggered GitHub Actions workflow ml-retrain.yml on " + repo + "@" + ref + "\n");
                return new RetrainingProcessResult(true, "REMOTE_DISPATCHED",
                        "Dispatched GitHub Actions ml-retrain.yml workflow on " + repo + "@" + ref + ".",
                        initialFeedbackCount);
            }
            String err = "GitHub Actions dispatch failed with HTTP " + resp.statusCode();
            MlRetrainingProcessRunnerImpl.appendLog(executionLogs, logLock, "[" + Instant.now(clock) + "] [ERROR] [RemoteDispatch] " + err + "\n");
            return new RetrainingProcessResult(false, "FAILED_REMOTE_DISPATCH", err, initialFeedbackCount);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return new RetrainingProcessResult(false, "INTERRUPTED", "Remote retraining dispatch interrupted", initialFeedbackCount);
        } catch (Exception e) {
            String safe = LoggingUtils.sanitize(MlRetrainingProcessRunnerImpl.redactSecrets(e.getMessage(), secrets));
            MlRetrainingProcessRunnerImpl.appendLog(executionLogs, logLock, "[" + Instant.now(clock) + "] [ERROR] [RemoteDispatch] " + safe + "\n");
            return new RetrainingProcessResult(false, "FAILED_REMOTE_DISPATCH", "Remote dispatch failed: " + safe, initialFeedbackCount);
        }
    }

    private RetrainingProcessResult dispatchHuggingFaceJob(
            String hfToken,
            String trainingToken,
            boolean forceRetrain,
            long initialFeedbackCount,
            StringBuilder executionLogs,
            ReentrantLock logLock,
            List<String> secrets
    ) {
        if (trainingToken == null || trainingToken.isBlank()) {
            return configurationFailure(executionLogs, logLock, "ML_FEEDBACK_TOKEN is not configured.");
        }
        String spaceRepo = properties.spaceRepo();
        int slash = spaceRepo.indexOf('/');
        String namespace = slash > 0 ? spaceRepo.substring(0, slash) : "Yoge-2004";
        String url = "https://huggingface.co/api/jobs/" + namespace;
        String scriptUrl = "https://raw.githubusercontent.com/Yoge-2004/expense-tracker/main/ml/jobs/hf_retrain.py";
        try (HttpClient client = HttpClient.newBuilder()
                .followRedirects(HttpClient.Redirect.NEVER)
                .connectTimeout(Duration.ofSeconds(10))
                .build()) {
            Map<String, String> jobEnv = new LinkedHashMap<>();
            jobEnv.put("EXPENSE_ML_SCHEDULED", "1");
            jobEnv.put("EXPENSE_ML_FORCE_RETRAIN", forceRetrain ? "1" : "0");
            jobEnv.put("EXPENSE_ML_NO_TRANSFORMER", properties.noTransformer() ? "1" : "0");
            jobEnv.put("EXPENSE_ML_FEEDBACK_THRESHOLD", String.valueOf(properties.feedbackThreshold()));
            jobEnv.put("EXPENSE_ML_FEEDBACK_URL", properties.spaceUrl());
            jobEnv.put("HF_MODEL_REPO", properties.modelRepo());
            jobEnv.put("HF_SPACE_REPO", properties.spaceRepo());
            jobEnv.put("HF_SPACE_URL", properties.spaceUrl());

            Map<String, String> jobSecrets = new LinkedHashMap<>();
            jobSecrets.put("HF_TOKEN", hfToken);
            jobSecrets.put("EXPENSE_ML_FEEDBACK_TOKEN", trainingToken);

            Map<String, Object> body = new LinkedHashMap<>();
            body.put("dockerImage", "ghcr.io/astral-sh/uv:python3.14-bookworm-slim");
            body.put("command", List.of("uv", "run", scriptUrl));
            body.put("flavor", "cpu-basic");
            body.put("timeoutSeconds", Math.min(properties.timeoutSeconds(), 3600L));
            body.put("environment", jobEnv);
            body.put("secrets", jobSecrets);

            String json = objectMapper.writeValueAsString(body);
            HttpRequest req = HttpRequest.newBuilder()
                    .uri(URI.create(url))
                    .timeout(Duration.ofSeconds(20))
                    .header("Accept", "application/json")
                    .header("Authorization", "Bearer " + hfToken)
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(json, StandardCharsets.UTF_8))
                    .build();
            HttpResponse<String> resp = client.send(req, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            if (resp.statusCode() >= 200 && resp.statusCode() < 300) {
                MlRetrainingProcessRunnerImpl.appendLog(executionLogs, logLock, "[" + Instant.now(clock)
                        + "] [INFO] [RemoteDispatch] Dispatched Hugging Face retraining job in namespace " + namespace + "\n");
                return new RetrainingProcessResult(true, "REMOTE_DISPATCHED",
                        "Dispatched Hugging Face retraining job in namespace " + namespace + ".",
                        initialFeedbackCount);
            }
            String err = "Hugging Face Job dispatch failed with HTTP " + resp.statusCode();
            MlRetrainingProcessRunnerImpl.appendLog(executionLogs, logLock, "[" + Instant.now(clock) + "] [ERROR] [RemoteDispatch] " + err + "\n");
            return new RetrainingProcessResult(false, "FAILED_REMOTE_DISPATCH", err, initialFeedbackCount);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return new RetrainingProcessResult(false, "INTERRUPTED", "Remote retraining dispatch interrupted", initialFeedbackCount);
        } catch (Exception e) {
            String safe = LoggingUtils.sanitize(MlRetrainingProcessRunnerImpl.redactSecrets(e.getMessage(), secrets));
            MlRetrainingProcessRunnerImpl.appendLog(executionLogs, logLock, "[" + Instant.now(clock) + "] [ERROR] [RemoteDispatch] " + safe + "\n");
            return new RetrainingProcessResult(false, "FAILED_REMOTE_DISPATCH", "Remote dispatch failed: " + safe, initialFeedbackCount);
        }
    }

    private String resolveGithubRetrainToken() {
        String token = System.getenv("GITHUB_RETRAIN_TOKEN");
        if (token == null || token.isBlank()) {
            token = System.getenv("ML_RETRAINING_GITHUB_TOKEN");
        }
        return token != null ? token.trim() : "";
    }

    private String resolveEffectiveHfToken() {
        if (!properties.hfToken().isBlank()) {
            return properties.hfToken().trim();
        }
        String env = System.getenv("HF_TOKEN");
        return env != null ? env.trim() : "";
    }

    private RetrainingProcessResult configurationFailure(StringBuilder logs, ReentrantLock logLock, String message) {
        MlRetrainingProcessRunnerImpl.appendLog(logs, logLock, "[" + Instant.now(clock) + "] [ERROR] " + message + "\n");
        return new RetrainingProcessResult(false, "FAILED", message, 0L);
    }
}
