package com.example.expensetracker.domain.admin.service.ml.retrain;


import com.example.expensetracker.domain.admin.service.ml.artifact.MlArtifactStore;
import com.example.expensetracker.domain.admin.service.audit.AdminAuditService;
import com.example.expensetracker.domain.ai.repository.MlFeedbackRepository;
import com.example.expensetracker.domain.ai.service.MlInferenceClient;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.security.StepUpPinVerifier;
import com.example.expensetracker.infrastructure.exception.BadRequestException;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import lombok.extern.slf4j.Slf4j;

import java.io.File;
import java.time.Clock;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.Executor;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Coordinates step-up PIN-gated ML retraining execution (local Python subprocess or
 * remote dispatch), live log streaming, and single-flight concurrency protection.
 */
@Slf4j
public final class AdminMlRetrainingCoordinator {

    private static final List<String> TRAINING_READY_STATUSES = List.of("eligible", "approved");

    private final MlFeedbackRepository feedbackRepository;
    private final MlInferenceClient inferenceClient;
    private final AdminAuditService auditService;
    private final StepUpPinVerifier stepUpPinVerifier;
    private final MlRetrainingProcessRunner processRunner;
    private final MlArtifactStore artifactStore;
    private final Clock clock;
    private final String trainingToken;
    private final int serverPort;
    private final Executor retrainingExecutor;

    private final AtomicBoolean retrainingInProgress = new AtomicBoolean(false);
    private volatile String activeRunId;
    private volatile Instant activeRunStartedAt;
    private volatile String activeRunLogs = "";

    public AdminMlRetrainingCoordinator(
            MlFeedbackRepository feedbackRepository,
            MlInferenceClient inferenceClient,
            AdminAuditService auditService,
            StepUpPinVerifier stepUpPinVerifier,
            MlRetrainingProcessRunner processRunner,
            MlArtifactStore artifactStore,
            Clock clock,
            String trainingToken,
            int serverPort,
            Executor retrainingExecutor) {
        this.feedbackRepository = feedbackRepository;
        this.inferenceClient = inferenceClient;
        this.auditService = auditService;
        this.stepUpPinVerifier = stepUpPinVerifier;
        this.processRunner = processRunner;
        this.artifactStore = artifactStore;
        this.clock = clock;
        this.trainingToken = trainingToken;
        this.serverPort = serverPort;
        this.retrainingExecutor = retrainingExecutor;
    }

   public  boolean isInProgress() {
        return retrainingInProgress.get();
    }

   public  String getActiveRunId() {
        return activeRunId;
    }

   public  Instant getActiveRunStartedAt() {
        return activeRunStartedAt;
    }

   public  String getActiveRunLogs() {
        return activeRunLogs;
    }

   public  Map<String, Object> triggerRetraining(String stepUpPin, User actor, String actorLabel,
                                          String ipAddress, String userAgent) {
        if (actor == null) {
            throw new BadRequestException("Authenticated admin actor is required");
        }
        if (stepUpPin == null || stepUpPin.isBlank()) {
            throw new BadRequestException("Step-up Security PIN is required for triggering model retraining");
        }
        stepUpPinVerifier.verify(actor, stepUpPin);

        if (!retrainingInProgress.compareAndSet(false, true)) {
            throw new BadRequestException("A model retraining evaluation run is already in progress. Please wait for it to finish.");
        }

        try {
            File pythonExe = processRunner.resolvePythonExecutable();
            File retrainScript = processRunner.resolveRetrainScript();
            boolean localAvailable = pythonExe != null && retrainScript != null && retrainScript.exists();
            boolean remoteAvailable = !localAvailable && processRunner.canDispatchRemoteRetraining();
            if (!localAvailable && !remoteAvailable) {
                if (pythonExe == null) {
                    throw new BadRequestException("Python executable could not be resolved for ML retraining");
                }
                throw new BadRequestException("ML retraining script not found at ml/jobs/retrain.py (configure GITHUB_RETRAIN_TOKEN or HF_TOKEN for remote retraining in serving containers)");
            }

            auditService.recordAction(
                    actor.getId(), actorLabel, "TRIGGER_ML_RETRAINING", "ML_MODEL", "production",
                    "Admin manually triggered retraining evaluation pipeline with PIN step-up verification.",
                    ipAddress, userAgent);

            Instant startTime = Instant.now(clock);
            String runId = "run_manual_" + startTime.toEpochMilli();
            StringBuilder executionLogs = new StringBuilder();
            executionLogs.append(String.format(
                    Locale.ROOT,
                    "[%s] [INFO] [AdminStepUp] Step-Up PIN verified for operator: %s (runId: %s)\n",
                    startTime, LoggingUtils.maskEmail(actor.getEmail()), runId));

            long feedbackCount = feedbackRepository.countByTrainingStatusIn(TRAINING_READY_STATUSES);
            if (localAvailable) {
                executionLogs.append(String.format(
                        Locale.ROOT,
                        "[%s] [INFO] [ProcessBuilder] Dispatched Python job: %s %s\n",
                        startTime, pythonExe.getPath(), retrainScript.getPath()));
            } else {
                executionLogs.append(String.format(
                        Locale.ROOT,
                        "[%s] [INFO] [RemoteDispatch] Local ml/jobs/retrain.py unavailable; dispatching remote retraining job.\n",
                        startTime));
            }

            String initialLogs = executionLogs.toString();
            this.activeRunId = runId;
            this.activeRunStartedAt = startTime;
            this.activeRunLogs = initialLogs;
            artifactStore.saveExecutionLogs(initialLogs);

            retrainingExecutor.execute(() -> runRetrainingJob(
                    runId, startTime, actorLabel, localAvailable, pythonExe, retrainScript, feedbackCount, executionLogs));

            Map<String, Object> response = new LinkedHashMap<>();
            response.put("success", true);
            response.put("runId", runId);
            response.put("status", "RUNNING");
            response.put("inProgress", true);
            response.put("message", "ML retraining started in background. Live progress is streaming to /api/admin/ml/retrain/logs.");
            response.put("logs", initialLogs);
            return response;
        } catch (RuntimeException ex) {
            retrainingInProgress.set(false);
            this.activeRunId = null;
            this.activeRunStartedAt = null;
            throw ex;
        }
    }

   private  void runRetrainingJob(
            String runId, Instant startTime, String actorLabel, boolean localAvailable,
            File pythonExe, File retrainScript, long feedbackCount, StringBuilder executionLogs) {
        try {
            MlRetrainingProcessRunner.RetrainingProcessResult result;
            if (localAvailable) {
                result = processRunner.executeRetraining(
                        pythonExe, retrainScript, serverPort, trainingToken, feedbackCount, true, executionLogs,
                        liveSnapshot -> {
                            this.activeRunLogs = liveSnapshot;
                            artifactStore.saveExecutionLogs(liveSnapshot);
                        });
                if (result.success() && "COMPLETED_PROMOTED".equals(result.status())) {
                    try {
                        inferenceClient.reloadModels();
                        executionLogs.append(String.format(
                                Locale.ROOT,
                                "[%s] [INFO] [HotReload] Triggered /api/v1/reload on local ML inference service.\n",
                                Instant.now(clock)));
                    } catch (RuntimeException reloadEx) {
                        log.warn("Post-promotion ML model reload failed: {}", LoggingUtils.sanitize(reloadEx.getMessage()));
                    }
                }
            } else {
                result = processRunner.dispatchRemoteRetraining(trainingToken, feedbackCount, true, executionLogs);
            }

            persistRunOutcome(runId, startTime, actorLabel, result.status(), result.feedbackCount(),
                    result.runMessage(), executionLogs.toString());
        } catch (RuntimeException ex) {
            String safeMsg = LoggingUtils.sanitize(ex.getMessage());
            log.error("Background ML retraining run {} failed unexpectedly: {}", runId, safeMsg, ex);
            executionLogs.append(String.format(
                    Locale.ROOT, "[%s] [ERROR] Background retraining job failed: %s\n", Instant.now(clock), safeMsg));
            persistRunOutcome(runId, startTime, actorLabel, "FAILED", feedbackCount,
                    "Execution failed: " + safeMsg, executionLogs.toString());
        } finally {
            retrainingInProgress.set(false);
            this.activeRunId = null;
            this.activeRunStartedAt = null;
        }
    }

   private  void persistRunOutcome(String runId, Instant startTime, String actorLabel,
                                   String status, long feedbackCount, String message, String finalLogs) {
        this.activeRunLogs = finalLogs;
        artifactStore.saveExecutionLogs(finalLogs);

        Map<String, Object> runRecord = new LinkedHashMap<>();
        runRecord.put("runId", runId);
        runRecord.put("timestamp", startTime.toString());
        runRecord.put("trigger", "MANUAL_STEP_UP_PIN (" + actorLabel + ")");
        runRecord.put("status", status);
        runRecord.put("feedbackConsumed", feedbackCount);
        runRecord.put("message", message);
        artifactStore.recordRunHistory(runRecord);
    }
}
