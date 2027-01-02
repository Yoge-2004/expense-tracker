package com.example.expensetracker.domain.admin.service.ml.retrain;

import com.example.expensetracker.domain.admin.service.ml.retrain.MlRetrainingProcessRunner.RetrainingProcessResult;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.locks.ReentrantLock;
import java.util.function.Consumer;
import java.util.regex.Pattern;
import lombok.extern.slf4j.Slf4j;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * Package-private handler for draining ML retraining process output, enforcing process-tree
 * termination, and translating the final JSON summary into a {@link RetrainingProcessResult}.
 */
@Slf4j
final class MlRetrainingOutputHandler {

    private static final int MAX_STATUS_LENGTH = 48;
    private static final int MAX_ERROR_DETAIL_CHARS = 240;
    private static final Pattern NON_STATUS_TOKEN_CHARS = Pattern.compile("[^A-Z0-9_]");
    private static final long LIVE_LOG_FLUSH_INTERVAL_NS = 400_000_000L;
    private static final int MAX_SINGLE_LINE_CHARS = 4096;

    private MlRetrainingOutputHandler() {}

    static void terminateProcessTree(Process process, long graceSeconds) throws InterruptedException {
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

    static void forceTerminateDescendants(Process process) {
        process.descendants().forEach(descendant -> {
            if (descendant.isAlive()) {
                descendant.destroyForcibly();
            }
        });
    }

    static void drainOutput(
            Process process,
            StringBuilder processOutput,
            ReentrantLock outputLock,
            StringBuilder executionLogs,
            ReentrantLock logLock,
            List<String> secretsToRedact,
            Consumer<String> onLogUpdate,
            Clock clock) {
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
                            handleProcessLine(rawLine, processOutput, outputLock, executionLogs, logLock, secretsToRedact, clock);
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
                handleProcessLine(lineBuf.toString(), processOutput, outputLock, executionLogs, logLock, secretsToRedact, clock);
                dirty = true;
            }
            if (dirty && onLogUpdate != null) {
                notifyLiveLogs(executionLogs, logLock, onLogUpdate);
            }
        } catch (IOException e) {
            if (process.isAlive()) {
                log.warn("Could not continue reading ML retraining output: {}",
                        LoggingUtils.sanitize(MlRetrainingLogSupport.redactSecrets(e.getMessage(), secretsToRedact)));
            }
        }
    }

    private static void handleProcessLine(
            String rawLine, StringBuilder processOutput, ReentrantLock outputLock,
            StringBuilder executionLogs, ReentrantLock logLock, List<String> secretsToRedact, Clock clock) {
        String safeLine = MlRetrainingLogSupport.redactSecrets(
                MlRetrainingLogSupport.cleanControlChars(rawLine), secretsToRedact);
        outputLock.lock();
        try {
            MlRetrainingLogSupport.appendTail(processOutput, safeLine + "\n", MlRetrainingLogSupport.MAX_RESULT_CHARS, null);
        } finally {
            outputLock.unlock();
        }
        MlRetrainingLogSupport.appendProcessLine(executionLogs, logLock, clock, safeLine);
    }

    private static void notifyLiveLogs(StringBuilder executionLogs, ReentrantLock logLock, Consumer<String> onLogUpdate) {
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

    static RetrainingProcessResult resultForExitCode(
            int exitCode, String processOutput, long fallbackFeedbackCount, ObjectMapper objectMapper) {
        if (exitCode != 0) {
            String detail = extractLastNonBlankLine(processOutput);
            String msg = detail.isEmpty()
                    ? "Retraining process failed with exit code " + exitCode
                    : "Retraining process failed with exit code " + exitCode + ": " + detail;
            return new RetrainingProcessResult(false, "FAILED_EXIT_" + exitCode, msg, fallbackFeedbackCount);
        }

        JsonNode summary = readFinalSummary(processOutput, objectMapper);
        if (summary == null) {
            return new RetrainingProcessResult(true, "EVALUATED",
                    "Retraining process exited normally, but did not print a result summary.", fallbackFeedbackCount);
        }

        String summaryStatus = summary.path("status").asString("").trim().toLowerCase(Locale.ROOT);
        long feedbackCount = summary.path("feedback_consumed")
                .asLong(summary.path("feedback_count").asLong(fallbackFeedbackCount));
        String revision = summary.path("candidate_revision").asString("").trim();
        String decisionReason = summary.path("decision").path("reason").asString("").trim();
        return switch (summaryStatus) {
            case "skipped" -> new RetrainingProcessResult(true, "SKIPPED_INSUFFICIENT_FEEDBACK",
                    "Evaluated feedback threshold: " + feedbackCount + " / "
                            + summary.path("threshold").asLong(500)
                            + " approved corrections. Insufficient new samples; production baseline maintained.",
                    feedbackCount);
            case "promoted" -> new RetrainingProcessResult(true, "COMPLETED_PROMOTED",
                    formatOutcomeMessage("Promoted", revision, decisionReason,
                            "Retraining completed successfully and candidate models passed validation gates."),
                    feedbackCount);
            case "rejected" -> new RetrainingProcessResult(true, "REJECTED_VALIDATION",
                    formatOutcomeMessage("Rejected", revision, decisionReason,
                            "Retraining completed, but the candidate did not pass the production validation gates."),
                    feedbackCount);
            default -> {
                String normalized = normalizeStatusToken(summaryStatus);
                yield new RetrainingProcessResult(true, normalized,
                        "Retraining evaluation completed with status: "
                                + (summaryStatus.isBlank() ? "unknown" : normalized.toLowerCase(Locale.ROOT)),
                        feedbackCount);
            }
        };
    }

    private static String formatOutcomeMessage(String prefix, String revision, String reason, String fallback) {
        if (reason.isEmpty() && revision.isEmpty()) {
            return fallback;
        }
        String label = revision.isEmpty() ? prefix : prefix + " " + revision;
        return reason.isEmpty() ? label + ". " + fallback : label + ": " + reason;
    }

    private static String extractLastNonBlankLine(String output) {
        if (output == null || output.isBlank()) {
            return "";
        }
        String[] lines = output.split("\\R");
        for (int i = lines.length - 1; i >= 0; i--) {
            String trimmed = lines[i].trim();
            if (!trimmed.isEmpty()) {
                return trimmed.length() > MAX_ERROR_DETAIL_CHARS
                        ? trimmed.substring(0, MAX_ERROR_DETAIL_CHARS) + "..."
                        : trimmed;
            }
        }
        return "";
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

    private static JsonNode readFinalSummary(String output, ObjectMapper objectMapper) {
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
}
