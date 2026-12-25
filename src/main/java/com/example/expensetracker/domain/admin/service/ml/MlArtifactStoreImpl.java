package com.example.expensetracker.domain.admin.service.ml;

import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import com.example.expensetracker.domain.admin.config.MlRetrainingProperties;
import com.example.expensetracker.domain.ai.dto.MlLogEntryDto;
import com.example.expensetracker.domain.ai.service.MlInferenceClient;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import java.io.File;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.channels.SeekableByteChannel;
import java.nio.charset.StandardCharsets;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.StandardOpenOption;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.LinkedHashMap;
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
    private static final int MAX_MANIFEST_DIRS_SCANNED = 50;
    private static final int MAX_LOG_READ_BYTES = 512 * 1024;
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
        for (File manifestFile : listRunManifests()) {
            try {
                boolean automationRun = manifestFile.toPath().normalize().startsWith(automationOutputDirectory());
                File metricsFile = automationRun
                        ? new File(manifestFile.getParentFile(), "candidate/metrics.json")
                        : manifestFile;
                if (automationRun && !hasPromotionRecord(manifestFile)) {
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

    private boolean hasPromotionRecord(File manifestFile) {
        File promotionSummary = new File(manifestFile.getParentFile(), "candidate/promotion-summary.json");
        if (!promotionSummary.isFile()) {
            return false;
        }
        try {
            return "promoted".equalsIgnoreCase(objectMapper.readTree(promotionSummary).path("status").asString());
        } catch (Exception e) {
            log.warn("Could not check promotion record in {}: {}",
                    LoggingUtils.sanitize(promotionSummary.getName()), LoggingUtils.sanitize(e.getMessage()));
            return false;
        }
    }

    @Override
    public void saveExecutionLogs(String logs) {
        String content = logs != null ? logs : "";
        try {
            Path dir = automationOutputDirectory();
            Files.createDirectories(dir);
            writeAtomically(dir.resolve("retrain-execution.log"), content.getBytes(StandardCharsets.UTF_8));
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
                            if (item != null) {
                                runs.add(item);
                            }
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
            writeAtomically(target, serialized);
        } catch (Exception e) {
            log.error("Failed to persist run history: {}", LoggingUtils.sanitize(e.getMessage()));
        } finally {
            historyLock.writeLock().unlock();
        }
    }

    @Override
    public List<Map<String, Object>> loadRunsHistory() {
        List<Map<String, Object>> allRuns = new ArrayList<>();

        historyLock.readLock().lock();
        try {
            Path historyPath = automationOutputDirectory().resolve("runs-history.json");
            if (Files.isRegularFile(historyPath)) {
                try {
                    List<Map<String, Object>> diskRuns = objectMapper.readValue(historyPath.toFile(), RUN_HISTORY_TYPE);
                    if (diskRuns != null) {
                        for (Map<String, Object> run : diskRuns) {
                            if (run != null) {
                                allRuns.add(run);
                            }
                        }
                    }
                } catch (Exception e) {
                    log.warn("Failed to parse runs-history.json: {}", LoggingUtils.sanitize(e.getMessage()));
                }
            }
        } finally {
            historyLock.readLock().unlock();
        }

        for (File manifest : listRunManifests()) {
            try {
                JsonNode root = objectMapper.readTree(manifest);
                JsonNode selected = root.path("selected_model");
                String runId = root.path("run_id").asString(manifest.getParentFile().getName());
                long rows = root.path("models").path("category_tfidf").path("final_training_rows").asLong(0);
                double accuracy = selected.path("test_accuracy").asDouble(Double.NaN);
                double macroF1 = selected.path("test_macro_f1").asDouble(Double.NaN);

                Map<String, Object> run = new LinkedHashMap<>();
                run.put("runId", "manifest_" + runId);
                run.put("timestamp", root.path("created_at_utc").asString(
                        Instant.ofEpochMilli(manifest.lastModified()).toString()));
                run.put("trigger", "MODEL_MANIFEST");
                run.put("status", manifestStatus(manifest, root));
                run.put("feedbackConsumed", root.path("feedback_consumed").asLong(0));

                Map<String, Object> metrics = new LinkedHashMap<>();
                if (Double.isFinite(macroF1)) metrics.put("macroF1", macroF1);
                if (Double.isFinite(accuracy)) metrics.put("accuracy", accuracy);
                if (rows > 0) metrics.put("samples", rows);
                if (!metrics.isEmpty()) run.put("metrics", metrics);

                String modelName = selected.path("name").asString("unknown");
                run.put("message", "Model manifest for " + modelName + " (" + runId + ").");
                allRuns.add(run);
            } catch (Exception e) {
                log.warn("Failed to parse model manifest {}: {}",
                        LoggingUtils.sanitize(manifest.getName()), LoggingUtils.sanitize(e.getMessage()));
            }
        }

        allRuns.sort(Comparator.comparing(
                run -> Objects.toString(run.get("timestamp"), ""),
                Comparator.reverseOrder()));
        if (allRuns.size() > MAX_RUNS_HISTORY) {
            return new ArrayList<>(allRuns.subList(0, MAX_RUNS_HISTORY));
        }
        return allRuns;
    }

    private String manifestStatus(File manifest, JsonNode root) {
        boolean automationRun = manifest.toPath().normalize().startsWith(automationOutputDirectory());
        if (!automationRun) {
            return root.path("status").asString("UNKNOWN").toUpperCase(Locale.ROOT);
        }

        File promotionSummary = new File(manifest.getParentFile(), "candidate/promotion-summary.json");
        if (promotionSummary.isFile()) {
            try {
                return objectMapper.readTree(promotionSummary).path("status").asString("PROMOTION_UNKNOWN")
                        .toUpperCase(Locale.ROOT);
            } catch (Exception e) {
                log.warn("Could not resolve promotion status from {}: {}",
                        LoggingUtils.sanitize(promotionSummary.getName()), LoggingUtils.sanitize(e.getMessage()));
            }
        }

        File promotionDecision = new File(manifest.getParentFile(), "candidate/promotion.json");
        if (promotionDecision.isFile()) {
            try {
                return objectMapper.readTree(promotionDecision).path("promote").asBoolean()
                        ? "PUBLISHING" : "REJECTED_VALIDATION";
            } catch (Exception e) {
                log.warn("Could not read promotion decision {}: {}",
                        LoggingUtils.sanitize(promotionDecision.getName()), LoggingUtils.sanitize(e.getMessage()));
            }
        }
        return "TRAINING_COMPLETED";
    }

    private List<File> listRunManifests() {
        List<File> manifests = new ArrayList<>();
        for (Path rootPath : List.of(automationOutputDirectory(), Path.of("ml/artifacts/master-runs"))) {
            File root = rootPath.toFile();
            if (!root.isDirectory()) {
                continue;
            }
            File[] runDirectories = root.listFiles(File::isDirectory);
            if (runDirectories == null) {
                continue;
            }
            Arrays.sort(runDirectories, Comparator.comparingLong(File::lastModified).reversed());
            for (int i = 0; i < Math.min(runDirectories.length, MAX_MANIFEST_DIRS_SCANNED); i++) {
                File manifest = new File(runDirectories[i], "manifest.json");
                if (manifest.isFile()) {
                    manifests.add(manifest);
                }
            }
        }
        manifests.sort(Comparator.comparingLong(File::lastModified).reversed());
        return manifests;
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
                String content = readBoundedTail(logPath);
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
                return String.format(
                        Locale.ROOT,
                        "[%s] [INFO] [expense_ml.jobs.retrain] Latest automation summary loaded from disk.\n"
                                + "[%s] [INFO] [expense_ml.jobs.retrain] Status: %s (reason: %s)\n"
                                + "[%s] [INFO] [expense_ml.jobs.retrain] Feedback evaluated: %d / threshold %d\n"
                                + "[%s] [INFO] [expense_ml.jobs.retrain] Active production revision: hf://%s@production",
                        modifiedAt,
                        modifiedAt, summary.path("status").asString(), summary.path("reason").asString(),
                        modifiedAt, summary.path("feedback_count").asLong(), summary.path("threshold").asLong(),
                        modifiedAt, retrainingProperties.modelRepo()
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

    private static String readBoundedTail(Path path) throws IOException {
        try (SeekableByteChannel channel = Files.newByteChannel(path, StandardOpenOption.READ)) {
            long size = channel.size();
            if (size <= 0L) {
                return "";
            }
            long startPos = Math.max(0L, size - MAX_LOG_READ_BYTES);
            channel.position(startPos);
            int toRead = (int) (size - startPos);
            ByteBuffer buffer = ByteBuffer.allocate(toRead);
            while (buffer.hasRemaining()) {
                if (channel.read(buffer) < 0) {
                    break;
                }
            }
            return new String(buffer.array(), 0, buffer.position(), StandardCharsets.UTF_8);
        }
    }

    private static void writeAtomically(Path target, byte[] data) throws IOException {
        Path parent = target.getParent();
        Path temp = Files.createTempFile(parent, target.getFileName().toString() + ".", ".tmp");
        try {
            Files.write(temp, data, StandardOpenOption.CREATE, StandardOpenOption.TRUNCATE_EXISTING, StandardOpenOption.WRITE);
            try {
                Files.move(temp, target, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
            } catch (AtomicMoveNotSupportedException _) {
                Files.move(temp, target, StandardCopyOption.REPLACE_EXISTING);
            }
        } catch (IOException ex) {
            Files.deleteIfExists(temp);
            throw ex;
        }
    }
}
