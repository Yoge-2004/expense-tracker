package com.example.expensetracker.domain.admin.service.ml.retrain;

import com.example.expensetracker.domain.admin.config.MlRetrainingProperties;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import java.io.File;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.locks.ReentrantLock;
import java.util.function.Consumer;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import tools.jackson.databind.ObjectMapper;

/** Runs the ML retraining script and translates its final JSON result. */
@Slf4j
@Service
public class MlRetrainingProcessRunnerImpl implements MlRetrainingProcessRunner {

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
            File pythonExe, File retrainScript, int serverPort,
            String trainingToken, long initialFeedbackCount, StringBuilder executionLogs) {
        return executeRetraining(pythonExe, retrainScript, serverPort, trainingToken, initialFeedbackCount, false, executionLogs);
    }

    @Override
    public RetrainingProcessResult executeRetraining(
            File pythonExe, File retrainScript, int serverPort,
            String trainingToken, long initialFeedbackCount, boolean forceRetrain, StringBuilder executionLogs) {
        return executeRetraining(
                pythonExe, retrainScript, serverPort, trainingToken, initialFeedbackCount, forceRetrain, executionLogs, null);
    }

    @Override
    public RetrainingProcessResult executeRetraining(
            File pythonExe, File retrainScript, int serverPort, String trainingToken,
            long initialFeedbackCount, boolean forceRetrain, StringBuilder executionLogs, Consumer<String> onLogUpdate) {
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
            String validationError = MlRetrainingEnvironmentBuilder.validateInputs(
                    pythonExe, retrainScript, serverPort, trainingToken);
            if (validationError != null) {
                return configurationFailure(executionLogs, logLock, validationError);
            }

            ProcessBuilder processBuilder = MlRetrainingEnvironmentBuilder.buildProcessBuilder(
                    pythonExe, retrainScript, serverPort, trainingToken, forceRetrain, properties, secretsToRedact);
            List<String> redactionList = List.copyOf(secretsToRedact);

            process = processBuilder.start();
            process.getOutputStream().close();
            Process runningProcess = process;
            outputReader = Thread.ofVirtual().name("ml-retraining-output").start(
                    () -> MlRetrainingOutputHandler.drainOutput(
                            runningProcess, processOutput, outputLock, executionLogs, logLock, redactionList, onLogUpdate, clock));

            boolean finished = process.waitFor(timeoutSeconds, TimeUnit.SECONDS);
            if (!finished) {
                timedOut = true;
                MlRetrainingOutputHandler.terminateProcessTree(process, terminationGraceSeconds);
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
                        "Retraining evaluation timed out after " + timeoutSeconds + " seconds", initialFeedbackCount);
            }

            String capturedOutput;
            outputLock.lock();
            try {
                capturedOutput = processOutput.toString();
            } finally {
                outputLock.unlock();
            }
            return MlRetrainingOutputHandler.resultForExitCode(
                    process.exitValue(), capturedOutput, initialFeedbackCount, objectMapper);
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
                MlRetrainingOutputHandler.forceTerminateDescendants(process);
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
        MlRetrainingLogSupport.scrubSensitiveEnvironment(environment);
    }

    static String redactSecrets(String text, List<String> secrets) {
        return MlRetrainingLogSupport.redactSecrets(text, secrets);
    }

    @Override
    public boolean canDispatchRemoteRetraining() {
        return new MlRemoteRetrainingDispatcher(objectMapper, properties, clock).canDispatchRemoteRetraining();
    }

    @Override
    public RetrainingProcessResult dispatchRemoteRetraining(
            String trainingToken, long initialFeedbackCount, boolean forceRetrain, StringBuilder executionLogs) {
        return new MlRemoteRetrainingDispatcher(objectMapper, properties, clock)
                .dispatchRemoteRetraining(trainingToken, initialFeedbackCount, forceRetrain, executionLogs);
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
        return MlRetrainingLogSupport.collapseTqdm(logText);
    }

    /** Checks whether tqdm line. */
    public static boolean isTqdmLine(String line) {
        return MlRetrainingLogSupport.isTqdmLine(line);
    }

    static void appendLog(StringBuilder logs, ReentrantLock logLock, String line) {
        MlRetrainingLogSupport.appendLog(logs, logLock, line);
    }

    static void appendTail(StringBuilder target, String value, int maxChars, String marker) {
        MlRetrainingLogSupport.appendTail(target, value, maxChars, marker);
    }
}
