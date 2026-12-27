package com.example.expensetracker.domain.admin.service.ml.artifact;

import com.example.expensetracker.infrastructure.logging.LoggingUtils;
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
import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import lombok.extern.slf4j.Slf4j;

/**
 * Package-private manifest discovery, promotion status parsing, and atomic/bounded file I/O
 * helpers for {@link MlArtifactStoreImpl}.
 */
@Slf4j
final class MlArtifactManifestSupport {

    private static final int MAX_MANIFEST_DIRS_SCANNED = 50;
    private static final int MAX_LOG_READ_BYTES = 512 * 1024;

    private MlArtifactManifestSupport() {}

    static boolean hasPromotionRecord(ObjectMapper objectMapper, File manifestFile) {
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

    static Map<String, Object> parseManifestRun(ObjectMapper objectMapper, File manifest, Path automationDir) throws IOException {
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
        run.put("status", manifestStatus(objectMapper, manifest, root, automationDir));
        run.put("feedbackConsumed", root.path("feedback_consumed").asLong(0));

        Map<String, Object> metrics = new LinkedHashMap<>();
        if (Double.isFinite(macroF1)) metrics.put("macroF1", macroF1);
        if (Double.isFinite(accuracy)) metrics.put("accuracy", accuracy);
        if (rows > 0) metrics.put("samples", rows);
        if (!metrics.isEmpty()) run.put("metrics", metrics);

        String modelName = selected.path("name").asString("unknown");
        run.put("message", "Model manifest for " + modelName + " (" + runId + ").");
        return run;
    }

    static String manifestStatus(ObjectMapper objectMapper, File manifest, JsonNode root, Path automationDir) {
        boolean automationRun = manifest.toPath().normalize().startsWith(automationDir);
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

    static List<File> listRunManifests(Path automationDir) {
        List<File> manifests = new ArrayList<>();
        for (Path rootPath : List.of(automationDir, Path.of("ml/artifacts/master-runs"))) {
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

    static String readBoundedTail(Path path) throws IOException {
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

    static void writeAtomically(Path target, byte[] data) throws IOException {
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
