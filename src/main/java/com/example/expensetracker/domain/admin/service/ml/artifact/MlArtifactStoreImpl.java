package com.example.expensetracker.domain.admin.service.ml.artifact;

import com.example.expensetracker.domain.admin.service.ml.retrain.MlRetrainingProcessRunner;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import com.example.expensetracker.domain.admin.config.MlRetrainingProperties;
import com.example.expensetracker.domain.ai.dto.MlLogEntryDto;
import com.example.expensetracker.domain.ai.service.MlInferenceClient;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.concurrent.locks.ReentrantReadWriteLock;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

/**
 * Concrete implementation of {@link MlArtifactStore} managing disk-based JSON manifests,
 * atomically persisted run histories, and bounded execution log files.
 *
 * @author Yogeshwaran
 */
@Slf4j
@Service
public class MlArtifactStoreImpl implements MlArtifactStore {

    private static final int MAX_RUNS_HISTORY = 50;
    private static final TypeReference<List<Map<String, Object>>> RUN_HISTORY_TYPE = new TypeReference<>() {};

    private final ObjectMapper objectMapper;
    private final MlRetrainingProcessRunner processRunner;
    private final MlRetrainingProperties retrainingProperties;
    private final Clock clock;
    private final ReentrantReadWriteLock historyLock = new ReentrantReadWriteLock();

    public MlArtifactStoreImpl(
            ObjectMapper objectMapper,
            MlRetrainingProcessRunner processRunner,
            MlRetrainingProperties retrainingProperties,
            Clock clock) {
        this.objectMapper = Objects.requireNonNull(objectMapper, "ObjectMapper must not be null");
        this.processRunner = Objects.requireNonNull(processRunner, "MlRetrainingProcessRunner must not be null");
        this.retrainingProperties = Objects.requireNonNull(retrainingProperties, "MlRetrainingProperties must not be null");
        this.clock = clock != null ? clock : Clock.systemUTC();
    }

    @Override
    public double readRealModelAccuracy() {
        Path automationDir = automationOutputDirectory();
        for (File manifestFile : MlArtifactManifestSupport.listRunManifests(automationDir)) {
            try {
                boolean automationRun = manifestFile.toPath().normalize().startsWith(automationDir);
                File metricsFile = automationRun
                        ? new File(manifestFile.getParentFile(), "candidate/metrics.json")
                        : manifestFile;
                if (automationRun && !MlArtifactManifestSupport.hasPromotionRecord(objectMapper, manifestFile)) {
                    continue;
                }
                if (!metricsFile.isFile()) {
                    continue;
                }
                JsonNode metrics = objectMapper.readTree(metricsFile);
                JsonNode selected = automationRun ? metrics : metrics.path("selected_model");
                double accuracy = selected.path("test_accuracy").asDouble(Double.NaN);
                if (Double.isFinite(accuracy) && accuracy >= 0.0 && accuracy <= 1.0) {
                    return accuracy;
                }
            } catch (Exception e) {
                log.warn("Could not read model metrics from {}: {}",
                        LoggingUtils.sanitize(manifestFile.getName()), LoggingUtils.sanitize(e.getMessage()));
            }
        }
        return 0.0;
    }

    @Override
    public void saveExecutionLogs(String logs) {
        String content = logs != null ? logs : "";
        try {
            Path dir = automationOutputDirectory();
            Files.createDirectories(dir);
            MlArtifactManifestSupport.writeAtomically(
                    dir.resolve("retrain-execution.log"), content.getBytes(StandardCharsets.UTF_8));
        } catch (Exception e) {
            log.warn("Failed to write retrain-execution.log: {}", LoggingUtils.sanitize(e.getMessage()));
        }
    }

    @Override
    public void recordRunHistory(Map<String, Object> runRecord) {
        if (runRecord == null) {
            return;
        }
        historyLock.writeLock().lock();
        try {
            Path dir = automationOutputDirectory();
            Files.createDirectories(dir);
            Path target = dir.resolve("runs-history.json");
            List<Map<String, Object>> runs = new ArrayList<>();
            if (Files.isRegularFile(target)) {
                try {
                    List<Map<String, Object>> existing = objectMapper.readValue(target.toFile(), RUN_HISTORY_TYPE);
                    if (existing != null) {
                        for (Map<String, Object> item : existing) {
                            if (item != null) runs.add(item);
                        }
                    }
                } catch (Exception e) {
                    log.warn("Resetting corrupt runs-history.json: {}", LoggingUtils.sanitize(e.getMessage()));
                }
            }
            runs.add(0, runRecord);
            if (runs.size() > MAX_RUNS_HISTORY) {
                runs = new ArrayList<>(runs.subList(0, MAX_RUNS_HISTORY));
            }
            byte[] serialized = objectMapper.writerWithDefaultPrettyPrinter().writeValueAsBytes(runs);
            MlArtifactManifestSupport.writeAtomically(target, serialized);
        } catch (Exception e) {
            log.error("Failed to persist run history: {}", LoggingUtils.sanitize(e.getMessage()));
        } finally {
            historyLock.writeLock().unlock();
        }
    }

    @Override
    public List<Map<String, Object>> loadRunsHistory() {
        List<Map<String, Object>> allRuns = new ArrayList<>();
        Path automationDir = automationOutputDirectory();

        historyLock.readLock().lock();
        try {
            Path historyPath = automationDir.resolve("runs-history.json");
            if (Files.isRegularFile(historyPath)) {
                try {
                    List<Map<String, Object>> diskRuns = objectMapper.readValue(historyPath.toFile(), RUN_HISTORY_TYPE);
                    if (diskRuns != null) {
                        for (Map<String, Object> run : diskRuns) {
                            if (run != null) allRuns.add(run);
                        }
                    }
                } catch (Exception e) {
                    log.warn("Failed to parse runs-history.json: {}", LoggingUtils.sanitize(e.getMessage()));
                }
            }
        } finally {
            historyLock.readLock().unlock();
        }

        for (File manifest : MlArtifactManifestSupport.listRunManifests(automationDir)) {
            try {
                allRuns.add(MlArtifactManifestSupport.parseManifestRun(objectMapper, manifest, automationDir));
            } catch (Exception e) {
                log.warn("Failed to parse model manifest {}: {}",
                        LoggingUtils.sanitize(manifest.getName()), LoggingUtils.sanitize(e.getMessage()));
            }
        }

        allRuns.sort(Comparator.comparing(
                run -> Objects.toString(run.get("timestamp"), ""),
                Comparator.reverseOrder()));
        return allRuns.size() > MAX_RUNS_HISTORY ? new ArrayList<>(allRuns.subList(0, MAX_RUNS_HISTORY)) : allRuns;
    }

    private Path automationOutputDirectory() {
        Path configured = Path.of(retrainingProperties.outputDirectory());
        return configured.isAbsolute() ? configured.normalize() : Path.of("ml").resolve(configured).normalize();
    }

    @Override
    public String loadTerminalLogs(MlInferenceClient inferenceClient) {
        Path logPath = automationOutputDirectory().resolve("retrain-execution.log");
        if (Files.isRegularFile(logPath)) {
            try {
                String content = MlArtifactManifestSupport.readBoundedTail(logPath);
                if (!content.isEmpty()) {
                    return processRunner.collapseTqdmProgress(content);
                }
            } catch (Exception e) {
                log.warn("Failed to read retrain-execution.log: {}", LoggingUtils.sanitize(e.getMessage()));
            }
        }

        File summaryFile = automationOutputDirectory().resolve("latest-summary.json").toFile();
        if (summaryFile.isFile()) {
            try {
                JsonNode summary = objectMapper.readTree(summaryFile);
                Instant modifiedAt = Instant.ofEpochMilli(summaryFile.lastModified());
                String reason = summary.path("reason").asString("");
                if (reason.isBlank()) reason = summary.path("decision").path("reason").asString("n/a");
                long fbCount = summary.path("feedback_consumed").asLong(summary.path("feedback_count").asLong(0));
                long threshold = summary.path("threshold").asLong(retrainingProperties.feedbackThreshold());
                return String.format(
                        Locale.ROOT,
                        "[%s] [INFO] [expense_ml.jobs.retrain] Latest automation summary loaded from disk.\n"
                                + "[%s] [INFO] [expense_ml.jobs.retrain] Status: %s (reason: %s)\n"
                                + "[%s] [INFO] [expense_ml.jobs.retrain] Feedback evaluated: %d / threshold %d\n"
                                + "[%s] [INFO] [expense_ml.jobs.retrain] Active production revision: hf://%s@production",
                        modifiedAt, modifiedAt, summary.path("status").asString(), reason,
                        modifiedAt, fbCount, threshold, modifiedAt, retrainingProperties.modelRepo()
                );
            } catch (Exception ex) {
                log.debug("Notice reading summary file {}: {}",
                        ex.getClass().getSimpleName(), LoggingUtils.sanitize(ex.getMessage()));
            }
        }

        Instant now = Instant.now(clock);
        StringBuilder sb = new StringBuilder();
        sb.append(String.format(Locale.ROOT, "[%s] [INFO] [expense_ml.engine] Retraining automation engine initialized.\n", now));
        sb.append(String.format(Locale.ROOT, "[%s] [INFO] [expense_ml.engine] Scheduled runner: Hugging Face uv-job (expense-tracker-ml-retrain) @ 0 2 * * 0\n", now));
        sb.append(String.format(Locale.ROOT, "[%s] [INFO] [expense_ml.engine] Trigger gate: >= %d feedback corrections\n",
                now, retrainingProperties.feedbackThreshold()));

        if (inferenceClient != null) {
            List<MlLogEntryDto> mlLogs = safeFetchMlLogs(inferenceClient);
            if (!mlLogs.isEmpty()) {
                sb.append(String.format(Locale.ROOT, "[%s] [INFO] [expense_ml.engine] Live Python ML engine events:\n", now));
                for (MlLogEntryDto entry : mlLogs) {
                    if (entry != null) {
                        sb.append(String.format(Locale.ROOT, "[%s] [%s] [%s] %s\n",
                                entry.timestamp(), entry.level(), entry.logger(), entry.message()));
                    }
                }
            } else {
                sb.append(String.format(Locale.ROOT, "[%s] [INFO] [expense_ml.engine] Waiting for trigger or scheduled run.\n", now));
            }
        }
        return sb.toString();
    }

    private static List<MlLogEntryDto> safeFetchMlLogs(MlInferenceClient inferenceClient) {
        try {
            List<MlLogEntryDto> logs = inferenceClient.getLogs(30, "INFO", null);
            return logs != null ? logs : List.of();
        } catch (RuntimeException e) {
            log.debug("Could not fetch live ML logs: {}", LoggingUtils.sanitize(e.getMessage()));
            return List.of();
        }
    }
}
