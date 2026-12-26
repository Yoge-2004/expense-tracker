package com.example.expensetracker.domain.admin.service.ml;

import com.example.expensetracker.domain.admin.config.MlRetrainingProperties;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.io.File;
import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Path;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.function.Consumer;
import java.util.Objects;
import java.util.Set;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.locks.ReentrantLock;
import java.util.regex.Pattern;

/** Runs the ML retraining script and translates its final JSON result. */
@Slf4j
@Service
public class MlRetrainingProcessRunnerImpl implements MlRetrainingProcessRunner {

    private static final int MAX_LOG_CHARS = 500_000;
    private static final int MAX_RESULT_CHARS = 1_000_000;
    private static final int MAX_STATUS_LENGTH = 48;
    private static final String TRUNCATED_LOG_MARKER = "[Earlier process output truncated]\n";
    private static final Pattern NON_STATUS_TOKEN_CHARS = Pattern.compile("[^A-Z0-9_]");
    private static final Pattern LINE_BREAK_PATTERN = Pattern.compile("\\r?\\n");
    private static final Pattern ANSI_ESCAPE_PATTERN = Pattern.compile("\\u001B\\[[0-?]*[ -/]*[@-~]|\\u001B[@-Z\\\\-_]");
    private static final Pattern CONTROL_CHAR_PATTERN = Pattern.compile("[\\u0000-\\u0008\\u000B\\u000C\\u000E-\\u001F\\u007F]");
    private static final Set<String> PRESERVED_ENV_KEYS = Set.of(
            "HF_TOKEN",
            "EXPENSE_ML_CONFIG",
            "EXPENSE_ML_PREPARED"
    );

    private static final List<String> SENSITIVE_ENV_PREFIXES = List.of(
            "JWT_",
            "SPRING_DATASOURCE_",
            "ADMIN_BOOTSTRAP_",
            "MAIL_",
            "SPRING_MAIL_",
            "GOOGLE_",
            "OAUTH_",
            "DATABASE_",
            "DB_",
            "POSTGRES_",
            "PGPASSWORD",
            "PGUSER",
            "AWS_",
            "OPENAI_",
            "GEMINI_",
            "STRIPE_",
            "TWILIO_",
            "ML_FEEDBACK_TOKEN",
            "ML_API_KEY",
            "APP_SECURITY_",
            "SECURITY_"
    );

    private static final List<String> SENSITIVE_ENV_SUBSTRINGS = List.of(
            "_SECRET",
            "_PASSWORD",
            "_PASSWD",
            "_PRIVATE_KEY",
            "API_KEY",
            "ACCESS_TOKEN",
            "REFRESH_TOKEN",
            "CLIENT_SECRET"
    );

    private final ObjectMapper objectMapper;
    private final MlRetrainingProperties properties;
    private final Clock clock;

    @Autowired
    public MlRetrainingProcessRunnerImpl(ObjectMapper objectMapper,
                                         MlRetrainingProperties properties,
                                         ObjectProvider<Clock> clockProvider) {
        this(objectMapper, properties,
                clockProvider != null ? clockProvider.getIfAvailable(Clock::systemUTC) : Clock.systemUTC());
    }

    public MlRetrainingProcessRunnerImpl(ObjectMapper objectMapper,
                                         MlRetrainingProperties properties,
                                         Clock clock) {
        this.objectMapper = Objects.requireNonNull(objectMapper, "objectMapper must not be null");
        this.properties = Objects.requireNonNull(properties, "properties must not be null");
        this.clock = clock != null ? clock : Clock.systemUTC();
    }

    @Override
    public RetrainingProcessResult executeRetraining(
            File pythonExe,
            File retrainScript,
            int serverPort,
            String trainingToken,
            long initialFeedbackCount,
            StringBuilder executionLogs
    ) {
        return executeRetraining(pythonExe, retrainScript, serverPort, trainingToken, initialFeedbackCount, false, executionLogs);
    }

    @Override
    public RetrainingProcessResult executeRetraining(
            File pythonExe,
            File retrainScript,
            int serverPort,
            String trainingToken,
            long initialFeedbackCount,
            boolean forceRetrain,
            StringBuilder executionLogs
    ) {
        return executeRetraining(
                pythonExe, retrainScript, serverPort, trainingToken, initialFeedbackCount, forceRetrain, executionLogs, null);
    }

    @Override
    public RetrainingProcessResult executeRetraining(
            File pythonExe,
            File retrainScript,
            int serverPort,
            String trainingToken,
            long initialFeedbackCount,
            boolean forceRetrain,
            StringBuilder executionLogs,
            Consumer<String> onLogUpdate
    ) {
        StringBuilder processOutput = new StringBuilder();
        ReentrantLock outputLock = new ReentrantLock();
        ReentrantLock logLock = new ReentrantLock();
        Process process = null;
        Thread outputReader = null;
        boolean timedOut = false;
        long timeoutSeconds = Math.max(1L, properties.timeoutSeconds());
        long terminationGraceSeconds = Math.max(1L, properties.terminationGraceSeconds());
        List<String> secretsToRedact = new ArrayList<>(2);

        try {
            if (trainingToken == null || trainingToken.isBlank()) {
                return configurationFailure(executionLogs, logLock, "ML_FEEDBACK_TOKEN is not configured.");
            }
            if (pythonExe == null || pythonExe.getPath().isBlank()) {
                return configurationFailure(executionLogs, logLock, "Python executable is not configured.");
            }
            if (retrainScript == null || !retrainScript.isFile()) {
                return configurationFailure(executionLogs, logLock, "Retraining script does not exist or is not a file.");
            }
            if (serverPort < 1 || serverPort > 65535) {
                return configurationFailure(executionLogs, logLock, "Server port must be between 1 and 65535.");
            }

            secretsToRedact.add(trainingToken);

            String pythonCommand = pythonExe.getParentFile() == null
                    ? pythonExe.getPath()
                    : pythonExe.getAbsolutePath();
            ProcessBuilder processBuilder = new ProcessBuilder(
                    pythonCommand,
                    retrainScript.getAbsolutePath()
            );
            File mlDirectory = new File(projectRoot(retrainScript), "ml").getAbsoluteFile();
            processBuilder.directory(mlDirectory);
            Map<String, String> environment = processBuilder.environment();
            scrubSensitiveEnvironment(environment);

            String hfToken = environment.get("HF_TOKEN");
            if (hfToken == null || hfToken.isBlank()) {
                if (!properties.hfToken().isBlank()) {
                    hfToken = properties.hfToken();
                    environment.put("HF_TOKEN", hfToken);
                } else {
                    environment.remove("HF_TOKEN");
                    hfToken = null;
                }
            }
            if (hfToken != null && !hfToken.isBlank()) {
                secretsToRedact.add(hfToken);
            }

            environment.put("EXPENSE_ML_FEEDBACK_URL", "http://127.0.0.1:" + serverPort);
            environment.put("EXPENSE_ML_FEEDBACK_TOKEN", trainingToken);
            environment.put("EXPENSE_ML_FEEDBACK_THRESHOLD", String.valueOf(properties.feedbackThreshold()));
            environment.put("EXPENSE_ML_SCHEDULED", "1");
            environment.put("EXPENSE_ML_FORCE_RETRAIN", forceRetrain ? "1" : "0");
            environment.put("EXPENSE_ML_NO_TRANSFORMER", properties.noTransformer() ? "1" : "0");
            // CPU-friendly defaults for 2-vCPU Spaces so all 5 models finish well within the 3600s timeout
            putIfBlank(environment, "EXPENSE_ML_BASELINE_MAX_ROWS", "300000");
            putIfBlank(environment, "EXPENSE_ML_MAX_MERCHANTS", "100000");
            putIfBlank(environment, "EXPENSE_ML_DUPLICATE_MAX_ROWS", "150000");
            putIfBlank(environment, "EXPENSE_ML_ANOMALY_MAX_ROWS", "150000");
            putIfBlank(environment, "EXPENSE_ML_FORECAST_MAX_ROWS", "150000");
            environment.put("HF_MODEL_REPO", properties.modelRepo());
            environment.put("HF_SPACE_REPO", properties.spaceRepo());
            environment.put("HF_SPACE_URL", properties.spaceUrl());
            putIfBlank(environment, "EXPENSE_ML_CONFIG", mlDirectory.toPath().resolve("config/datasets.yaml").toString());
            putIfBlank(environment, "EXPENSE_ML_PREPARED",
                    mlDirectory.toPath().resolve("data/prepared/transactions.parquet").toString());
            Path outputDirectory = Path.of(properties.outputDirectory());
            if (!outputDirectory.isAbsolute()) {
                outputDirectory = mlDirectory.toPath().resolve(outputDirectory);
            }
            environment.put("EXPENSE_ML_OUTPUT", outputDirectory.normalize().toString());
            processBuilder.redirectErrorStream(true);

            List<String> redactionList = List.copyOf(secretsToRedact);
            process = processBuilder.start();
            process.getOutputStream().close();
            Process runningProcess = process;
            outputReader = Thread.ofVirtual().name("ml-retraining-output").start(
                    () -> drainOutput(runningProcess, processOutput, outputLock, executionLogs, logLock, redactionList, onLogUpdate));

            boolean finished = process.waitFor(timeoutSeconds, TimeUnit.SECONDS);
            if (!finished) {
                timedOut = true;
                terminateProcessTree(process, terminationGraceSeconds);
            }

            if (outputReader != null) {
                long joinTimeoutMs = Math.multiplyExact(terminationGraceSeconds, 1_000L);
                outputReader.join(joinTimeoutMs);
                if (outputReader.isAlive()) {
                    process.getInputStream().close();
                    outputReader.join(1_000L);
                }
            }

            if (timedOut) {
                appendLog(executionLogs, logLock, "[" + Instant.now(clock) + "] [ERROR] Retraining process timed out after "
                        + timeoutSeconds + "s.\n");
                return new RetrainingProcessResult(false, "TIMED_OUT",
                        "Retraining evaluation timed out after " + timeoutSeconds + " seconds",
                        initialFeedbackCount);
            }

            String capturedOutput;
            outputLock.lock();
            try {
                capturedOutput = processOutput.toString();
            } finally {
                outputLock.unlock();
            }
            return resultForExitCode(process.exitValue(), capturedOutput, initialFeedbackCount);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            appendLog(executionLogs, logLock, "[" + Instant.now(clock) + "] [ERROR] Retraining process was interrupted.\n");
            return new RetrainingProcessResult(false, "INTERRUPTED", "Retraining process was interrupted", initialFeedbackCount);
        } catch (Exception e) {
            String safeMessage = LoggingUtils.sanitize(redactSecrets(e.getMessage(), secretsToRedact));
            log.error("Failed to execute ML retraining process: {}", safeMessage, e);
            appendLog(executionLogs, logLock, "[" + Instant.now(clock) + "] [ERROR] Process execution exception: "
                    + safeMessage + "\n");
            return new RetrainingProcessResult(false, "FAILED", "Execution failed: " + safeMessage, initialFeedbackCount);
        } finally {
            if (process != null) {
                forceTerminateDescendants(process);
                if (process.isAlive()) {
                    process.destroyForcibly();
                }
            }
            if (outputReader != null && outputReader.isAlive()) {
                outputReader.interrupt();
            }
        }
    }

    /** Executes {@code scrubSensitiveEnvironment} (scrub sensitive environment). */
    public static void scrubSensitiveEnvironment(Map<String, String> environment) {
        if (environment == null || environment.isEmpty()) {
            return;
        }
        environment.keySet().removeIf(MlRetrainingProcessRunnerImpl::isSensitiveEnvKey);
    }

    private static boolean isSensitiveEnvKey(String key) {
        if (key == null) {
            return false;
        }
        String upper = key.toUpperCase(Locale.ROOT);
        if (PRESERVED_ENV_KEYS.contains(upper)) {
            return false;
        }
        for (String prefix : SENSITIVE_ENV_PREFIXES) {
            if (upper.startsWith(prefix)) {
                return true;
            }
        }
        for (String token : SENSITIVE_ENV_SUBSTRINGS) {
            if (upper.contains(token)) {
                return true;
            }
        }
        return false;
    }

    private static void terminateProcessTree(Process process, long graceSeconds) throws InterruptedException {
        process.descendants().forEach(ProcessHandle::destroy);
        process.destroy();
        if (!process.waitFor(graceSeconds, TimeUnit.SECONDS)) {
            forceTerminateDescendants(process);
            process.destroyForcibly();
            process.waitFor(graceSeconds, TimeUnit.SECONDS);
        } else {
            forceTerminateDescendants(process);
        }
    }

    private static void forceTerminateDescendants(Process process) {
        process.descendants().forEach(descendant -> {
            if (descendant.isAlive()) {
                descendant.destroyForcibly();
            }
        });
    }

    private static final long LIVE_LOG_FLUSH_INTERVAL_NS = 400_000_000L;
    private static final int MAX_SINGLE_LINE_CHARS = 4096;

    private void drainOutput(Process process,
                             StringBuilder processOutput,
                             ReentrantLock outputLock,
                             StringBuilder executionLogs,
                             ReentrantLock logLock,
                             List<String> secretsToRedact,
                             Consumer<String> onLogUpdate) {
        long lastFlushNs = System.nanoTime();
        boolean dirty = false;
        StringBuilder lineBuf = new StringBuilder(256);
        try (InputStreamReader reader = new InputStreamReader(process.getInputStream(), StandardCharsets.UTF_8)) {
            char[] chunk = new char[1024];
            int read;
            while ((read = reader.read(chunk)) != -1) {
                for (int i = 0; i < read; i++) {
                    char c = chunk[i];
                    if (c == '\r' || c == '\n' || lineBuf.length() >= MAX_SINGLE_LINE_CHARS) {
                        if (!lineBuf.isEmpty()) {
                            String rawLine = lineBuf.toString();
                            lineBuf.setLength(0);
                            handleProcessLine(rawLine, processOutput, outputLock, executionLogs, logLock, secretsToRedact);
                            dirty = true;
                            long nowNs = System.nanoTime();
                            if (onLogUpdate != null && (nowNs - lastFlushNs) >= LIVE_LOG_FLUSH_INTERVAL_NS) {
                                notifyLiveLogs(executionLogs, logLock, onLogUpdate);
                                lastFlushNs = nowNs;
                                dirty = false;
                            }
                        }
                        if (c != '\r' && c != '\n') {
                            lineBuf.append(c);
                        }
                    } else {
                        lineBuf.append(c);
                    }
                }
            }
            if (!lineBuf.isEmpty()) {
                handleProcessLine(lineBuf.toString(), processOutput, outputLock, executionLogs, logLock, secretsToRedact);
                dirty = true;
            }
            if (dirty && onLogUpdate != null) {
                notifyLiveLogs(executionLogs, logLock, onLogUpdate);
            }
        } catch (IOException e) {
            if (process.isAlive()) {
                log.warn("Could not continue reading ML retraining output: {}",
                        LoggingUtils.sanitize(redactSecrets(e.getMessage(), secretsToRedact)));
            }
        }
    }

    private void handleProcessLine(String rawLine,
                                   StringBuilder processOutput,
                                   ReentrantLock outputLock,
                                   StringBuilder executionLogs,
                                   ReentrantLock logLock,
                                   List<String> secretsToRedact) {
        String cleanedLine = CONTROL_CHAR_PATTERN.matcher(
                ANSI_ESCAPE_PATTERN.matcher(rawLine).replaceAll("")).replaceAll("");
        String safeLine = redactSecrets(cleanedLine, secretsToRedact);
        outputLock.lock();
        try {
            appendTail(processOutput, safeLine + "\n", MAX_RESULT_CHARS, null);
        } finally {
            outputLock.unlock();
        }
        appendProcessLine(executionLogs, logLock, safeLine);
    }

    private void notifyLiveLogs(StringBuilder executionLogs, ReentrantLock logLock, Consumer<String> onLogUpdate) {
        if (executionLogs == null || onLogUpdate == null) {
            return;
        }
        String snapshot;
        logLock.lock();
        try {
            snapshot = executionLogs.toString();
        } finally {
            logLock.unlock();
        }
        try {
            onLogUpdate.accept(snapshot);
        } catch (RuntimeException ex) {
            log.debug("Live ML log update callback failed: {}", LoggingUtils.sanitize(ex.getMessage()));
        }
    }

    private static String redactSecrets(String text, List<String> secrets) {
        if (text == null || text.isEmpty() || secrets == null || secrets.isEmpty()) {
            return text == null ? "" : text;
        }
        String sanitized = text;
        for (String secret : secrets) {
            if (secret != null && !secret.isBlank() && sanitized.contains(secret)) {
                sanitized = sanitized.replace(secret, "[REDACTED]");
            }
        }
        return sanitized;
    }

    private RetrainingProcessResult resultForExitCode(
            int exitCode,
            String processOutput,
            long fallbackFeedbackCount
    ) {
        if (exitCode != 0) {
            String status = "FAILED_EXIT_" + exitCode;
            return new RetrainingProcessResult(false, status,
                    "Retraining process failed with exit code " + exitCode, fallbackFeedbackCount);
        }

        JsonNode summary = readFinalSummary(processOutput);
        if (summary == null) {
            return new RetrainingProcessResult(true, "EVALUATED",
                    "Retraining process exited normally, but did not print a result summary.", fallbackFeedbackCount);
        }

        String summaryStatus = summary.path("status").asString("").trim().toLowerCase(Locale.ROOT);
        long feedbackCount = summary.path("feedback_consumed")
                .asLong(summary.path("feedback_count").asLong(fallbackFeedbackCount));
        return switch (summaryStatus) {
            case "skipped" -> new RetrainingProcessResult(true, "SKIPPED_INSUFFICIENT_FEEDBACK",
                    "Evaluated feedback threshold: " + feedbackCount + " / "
                            + summary.path("threshold").asLong(500)
                            + " approved corrections. Insufficient new samples; production baseline maintained.",
                    feedbackCount);
            case "promoted" -> new RetrainingProcessResult(true, "COMPLETED_PROMOTED",
                    "Retraining completed successfully and candidate models passed validation gates.", feedbackCount);
            case "rejected" -> new RetrainingProcessResult(true, "REJECTED_VALIDATION",
                    "Retraining completed, but the candidate did not pass the production validation gates.", feedbackCount);
            default -> {
                String normalized = normalizeStatusToken(summaryStatus);
                yield new RetrainingProcessResult(true, normalized,
                        "Retraining evaluation completed with status: "
                                + (summaryStatus.isBlank() ? "unknown" : normalized.toLowerCase(Locale.ROOT)),
                        feedbackCount);
            }
        };
    }

    private static String normalizeStatusToken(String rawStatus) {
        if (rawStatus == null || rawStatus.isBlank()) {
            return "EVALUATED";
        }
        String cleaned = NON_STATUS_TOKEN_CHARS.matcher(rawStatus.toUpperCase(Locale.ROOT)).replaceAll("_");
        if (cleaned.length() > MAX_STATUS_LENGTH) {
            cleaned = cleaned.substring(0, MAX_STATUS_LENGTH);
        }
        return cleaned.replace("_", "").isEmpty() ? "EVALUATED" : cleaned;
    }

    private JsonNode readFinalSummary(String output) {
        int lineStart = output.length();
        while (lineStart > 0) {
            int previousNewline = output.lastIndexOf('\n', lineStart - 1);
            int candidateStart = previousNewline + 1;
            while (candidateStart < output.length()
                    && (output.charAt(candidateStart) == ' ' || output.charAt(candidateStart) == '\t')) {
                candidateStart++;
            }
            if (candidateStart < output.length() && output.charAt(candidateStart) == '{') {
                try {
                    JsonNode candidate = objectMapper.readTree(output.substring(candidateStart));
                    if (candidate != null && candidate.isObject() && candidate.has("status")) {
                        return candidate;
                    }
                } catch (JacksonException _) {
                    // Continue to an earlier top-level JSON block, if present.
                }
            }
            if (previousNewline < 0) {
                break;
            }
            lineStart = previousNewline;
        }
        return null;
    }


    @Override
    public boolean canDispatchRemoteRetraining() {
        return !resolveGithubRetrainToken().isBlank() || !resolveEffectiveHfToken().isBlank();
    }

    @Override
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
                appendLog(executionLogs, logLock, "[" + Instant.now(clock)
                        + "] [INFO] [RemoteDispatch] Triggered GitHub Actions workflow ml-retrain.yml on " + repo + "@" + ref + "\n");
                return new RetrainingProcessResult(true, "REMOTE_DISPATCHED",
                        "Dispatched GitHub Actions ml-retrain.yml workflow on " + repo + "@" + ref + ".",
                        initialFeedbackCount);
            }
            String err = "GitHub Actions dispatch failed with HTTP " + resp.statusCode();
            appendLog(executionLogs, logLock, "[" + Instant.now(clock) + "] [ERROR] [RemoteDispatch] " + err + "\n");
            return new RetrainingProcessResult(false, "FAILED_REMOTE_DISPATCH", err, initialFeedbackCount);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return new RetrainingProcessResult(false, "INTERRUPTED", "Remote retraining dispatch interrupted", initialFeedbackCount);
        } catch (Exception e) {
            String safe = LoggingUtils.sanitize(redactSecrets(e.getMessage(), secrets));
            appendLog(executionLogs, logLock, "[" + Instant.now(clock) + "] [ERROR] [RemoteDispatch] " + safe + "\n");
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
                appendLog(executionLogs, logLock, "[" + Instant.now(clock)
                        + "] [INFO] [RemoteDispatch] Dispatched Hugging Face retraining job in namespace " + namespace + "\n");
                return new RetrainingProcessResult(true, "REMOTE_DISPATCHED",
                        "Dispatched Hugging Face retraining job in namespace " + namespace + ".",
                        initialFeedbackCount);
            }
            String err = "Hugging Face Job dispatch failed with HTTP " + resp.statusCode();
            appendLog(executionLogs, logLock, "[" + Instant.now(clock) + "] [ERROR] [RemoteDispatch] " + err + "\n");
            return new RetrainingProcessResult(false, "FAILED_REMOTE_DISPATCH", err, initialFeedbackCount);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return new RetrainingProcessResult(false, "INTERRUPTED", "Remote retraining dispatch interrupted", initialFeedbackCount);
        } catch (Exception e) {
            String safe = LoggingUtils.sanitize(redactSecrets(e.getMessage(), secrets));
            appendLog(executionLogs, logLock, "[" + Instant.now(clock) + "] [ERROR] [RemoteDispatch] " + safe + "\n");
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

    @Override
    public File resolvePythonExecutable() {
        File[] candidates = {
                new File("ml/.venv/bin/python"),
                new File("../ml/.venv/bin/python"),
                new File(System.getProperty("user.dir", "."), "ml/.venv/bin/python")
        };
        for (File candidate : candidates) {
            if (candidate.isFile() && candidate.canExecute()) {
                return candidate;
            }
        }
        return new File("python3");
    }

    @Override
    public File resolveRetrainScript() {
        File[] candidates = {
                new File("ml/jobs/retrain.py"),
                new File("../ml/jobs/retrain.py"),
                new File(System.getProperty("user.dir", "."), "ml/jobs/retrain.py")
        };
        for (File candidate : candidates) {
            if (candidate.isFile()) {
                return candidate;
            }
        }
        return null;
    }

    private File projectRoot(File retrainScript) {
        File jobsDirectory = retrainScript.getAbsoluteFile().getParentFile();
        File mlDirectory = jobsDirectory != null ? jobsDirectory.getParentFile() : null;
        File rootDirectory = mlDirectory != null ? mlDirectory.getParentFile() : null;
        return rootDirectory != null ? rootDirectory : new File(".").getAbsoluteFile();
    }

    private static void putIfBlank(Map<String, String> environment, String key, String value) {
        String configured = environment.get(key);
        if (configured == null || configured.isBlank()) {
            environment.put(key, value);
        }
    }

    private RetrainingProcessResult configurationFailure(StringBuilder logs, ReentrantLock logLock, String message) {
        appendLog(logs, logLock, "[" + Instant.now(clock) + "] [ERROR] " + message + "\n");
        return new RetrainingProcessResult(false, "FAILED_CONFIGURATION", message, 0);
    }

    @Override
    public String collapseTqdmProgress(String logText) {
        return collapseTqdm(logText);
    }

    /** Executes {@code collapseTqdm} (collapse tqdm). */
    public static String collapseTqdm(String logText) {
        if (logText == null || logText.isBlank()) {
            return "";
        }
        String[] lines = LINE_BREAK_PATTERN.split(logText);
        List<String> result = new ArrayList<>();
        boolean inProgress = false;

        for (String line : lines) {
            boolean isTqdm = isTqdmLine(line);
            if (isTqdm) {
                if (inProgress && !result.isEmpty()) {
                    result.set(result.size() - 1, line);
                } else {
                    result.add(line);
                    inProgress = true;
                }
            } else {
                inProgress = false;
                result.add(line);
            }
        }
        return String.join("\n", result);
    }

    /** Checks whether tqdm line. */
    public static boolean isTqdmLine(String line) {
        if (line == null) {
            return false;
        }
        return line.contains("%|") || (line.contains("it/s") && line.contains("[")) || (line.contains("s/it") && line.contains("["));
    }

    private void appendProcessLine(StringBuilder logs, ReentrantLock logLock, String line) {
        if (logs == null) {
            return;
        }
        logLock.lock();
        try {
            String clean = line.replace("\r", "").stripTrailing();
            if (clean.isBlank()) {
                return;
            }

            boolean isTqdm = isTqdmLine(clean);
            if (isTqdm && !logs.isEmpty()) {
                int lastNewline = logs.lastIndexOf("\n", logs.length() - 2);
                String lastLine = lastNewline >= 0 ? logs.substring(lastNewline + 1) : logs.toString();
                if (isTqdmLine(lastLine)) {
                    int startReplace = lastNewline >= 0 ? lastNewline + 1 : 0;
                    logs.replace(startReplace, logs.length(), "[" + Instant.now(clock) + "] " + clean + "\n");
                    trimLog(logs);
                    return;
                }
            }
            appendTail(logs, "[" + Instant.now(clock) + "] " + clean + "\n", MAX_LOG_CHARS, TRUNCATED_LOG_MARKER);
        } finally {
            logLock.unlock();
        }
    }

    private static void appendLog(StringBuilder logs, ReentrantLock logLock, String line) {
        if (logs == null) {
            return;
        }
        logLock.lock();
        try {
            appendTail(logs, line, MAX_LOG_CHARS, TRUNCATED_LOG_MARKER);
        } finally {
            logLock.unlock();
        }
    }

    private static void trimLog(StringBuilder logs) {
        if (logs.length() > MAX_LOG_CHARS) {
            appendTail(logs, "", MAX_LOG_CHARS, TRUNCATED_LOG_MARKER);
        }
    }

    static void appendTail(StringBuilder target, String value, int maxChars, String marker) {
        target.append(value);
        if (maxChars <= 0) {
            target.setLength(0);
            return;
        }
        if (target.length() <= maxChars) {
            return;
        }

        int markerLen = marker == null ? 0 : marker.length();
        if (markerLen >= maxChars) {
            target.delete(0, target.length() - maxChars);
            return;
        }
        int removeThrough = Math.min(target.length(), target.length() - maxChars + markerLen);
        int nextLine = target.indexOf("\n", Math.max(0, removeThrough));
        int deleteEnd = (nextLine >= 0 && nextLine < target.length() - 1) ? nextLine + 1 : removeThrough;
        target.delete(0, deleteEnd);
        if (marker != null && target.indexOf(marker) != 0) {
            target.insert(0, marker);
        }
    }
}
