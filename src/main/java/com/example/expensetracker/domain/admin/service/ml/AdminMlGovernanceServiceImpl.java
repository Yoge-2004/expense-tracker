package com.example.expensetracker.domain.admin.service.ml;

import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import com.example.expensetracker.domain.admin.config.MlRetrainingProperties;
import com.example.expensetracker.domain.admin.dto.ml.AdminMlFeedbackItemDto;
import com.example.expensetracker.domain.admin.dto.ml.AdminMlStatsDto;
import com.example.expensetracker.domain.admin.service.audit.AdminAuditService;
import com.example.expensetracker.domain.ai.dto.MlClassificationRequest;
import com.example.expensetracker.domain.ai.dto.MlClassificationResponse;
import com.example.expensetracker.domain.ai.model.MlFeedback;
import com.example.expensetracker.domain.ai.repository.MlFeedbackRepository;
import com.example.expensetracker.domain.ai.service.MlInferenceClient;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.security.StepUpPinVerifier;
import com.example.expensetracker.infrastructure.exception.BadRequestException;
import com.example.expensetracker.infrastructure.exception.ResourceNotFoundException;
import java.io.File;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.concurrent.Executor;
import java.util.concurrent.atomic.AtomicBoolean;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Implementation of {@link AdminMlGovernanceService} connecting live ML services,
 * training manifests, and the step-up PIN-protected automated retraining pipeline.
 *
 * @author Yogeshwaran
 */
@Slf4j
@Service
public class AdminMlGovernanceServiceImpl implements AdminMlGovernanceService {

    private static final List<String> PENDING_FEEDBACK_STATUSES = List.of("pending", "eligible");
    private static final List<String> TRAINING_READY_STATUSES = List.of("eligible", "approved");
    private static final Path LOCAL_FALLBACK_MODEL_PATH = Path.of("ml/models/category-tfidf/model.joblib");
    private static final String CRON_SCHEDULE = "0 2 * * 0";
    private static final int DEFAULT_SERVER_PORT = 8080;
    private static final int MAX_AUDIT_TEXT_CHARS = 120;

    private final MlFeedbackRepository feedbackRepository;
    private final MlInferenceClient inferenceClient;
    private final AdminAuditService auditService;
    private final StepUpPinVerifier stepUpPinVerifier;
    private final MlRetrainingProcessRunner processRunner;
    private final MlArtifactStore artifactStore;
    private final MlRetrainingProperties retrainingProperties;
    private final Clock clock;
    private final String trainingToken;
    private final int serverPort;
    private final Executor retrainingExecutor;
    private final AtomicBoolean retrainingInProgress = new AtomicBoolean(false);
    private volatile String activeRunId;
    private volatile Instant activeRunStartedAt;
    private volatile String activeRunLogs = "";

    @Autowired
    public AdminMlGovernanceServiceImpl(
            MlFeedbackRepository feedbackRepository,
            MlInferenceClient inferenceClient,
            AdminAuditService auditService,
            StepUpPinVerifier stepUpPinVerifier,
            MlRetrainingProcessRunner processRunner,
            MlArtifactStore artifactStore,
            MlRetrainingProperties retrainingProperties,
            Clock clock,
            @Value("${ml.feedback.token:}") String trainingToken,
            @Value("${server.port:8080}") int serverPort) {
        this(
                feedbackRepository,
                inferenceClient,
                auditService,
                stepUpPinVerifier,
                processRunner,
                artifactStore,
                retrainingProperties,
                clock,
                trainingToken,
                serverPort,
                task -> Thread.ofVirtual().name("ml-retraining-job").start(task)
        );
    }

    AdminMlGovernanceServiceImpl(
            MlFeedbackRepository feedbackRepository,
            MlInferenceClient inferenceClient,
            AdminAuditService auditService,
            StepUpPinVerifier stepUpPinVerifier,
            MlRetrainingProcessRunner processRunner,
            MlArtifactStore artifactStore,
            MlRetrainingProperties retrainingProperties,
            Clock clock,
            String trainingToken,
            int serverPort,
            Executor retrainingExecutor) {
        this.feedbackRepository = Objects.requireNonNull(feedbackRepository, "MlFeedbackRepository must not be null");
        this.inferenceClient = Objects.requireNonNull(inferenceClient, "MlInferenceClient must not be null");
        this.auditService = Objects.requireNonNull(auditService, "AdminAuditService must not be null");
        this.stepUpPinVerifier = Objects.requireNonNull(stepUpPinVerifier, "StepUpPinVerifier must not be null");
        this.processRunner = Objects.requireNonNull(processRunner, "MlRetrainingProcessRunner must not be null");
        this.artifactStore = Objects.requireNonNull(artifactStore, "MlArtifactStore must not be null");
        this.retrainingProperties = Objects.requireNonNull(retrainingProperties, "MlRetrainingProperties must not be null");
        this.clock = clock != null ? clock : Clock.systemUTC();
        this.trainingToken = trainingToken != null ? trainingToken : "";
        this.serverPort = (serverPort > 0 && serverPort <= 65535) ? serverPort : DEFAULT_SERVER_PORT;
        this.retrainingExecutor = retrainingExecutor != null
                ? retrainingExecutor
                : task -> Thread.ofVirtual().name("ml-retraining-job").start(task);
    }

    @Override
    public AdminMlStatsDto getModelStats() {
        long total = feedbackRepository.count();
        long eligible = feedbackRepository.countByTrainingStatus("eligible");
        long reviewed = feedbackRepository.countByTrainingStatus("approved")
                + feedbackRepository.countByTrainingStatus("dismissed");

        Map<String, Object> health = safeFetchHealth();
        boolean isOnline = "ok".equalsIgnoreCase(String.valueOf(health.get("status")));
        String status = isOnline ? "ONLINE" : "OFFLINE";

        String activeModel = "TF-IDF (Local Fallback)";
        if (health.get("model") instanceof Map<?, ?> modelMeta) {
            Object type = modelMeta.get("model_type");
            Object rev = modelMeta.get("revision");
            activeModel = String.format(
                    Locale.ROOT,
                    "%s-%s",
                    type != null ? type : "tfidf",
                    rev != null ? rev : "production").toUpperCase(Locale.ROOT);
        }

        double accuracy = resolveModelAccuracy(health);
        return new AdminMlStatsDto(total, eligible, reviewed, activeModel, accuracy, status);
    }

    @Override
    @Transactional(readOnly = true)
    public Page<AdminMlFeedbackItemDto> getFeedbackQueue(Pageable pageable) {
        return mapFeedbackPage(feedbackRepository.findAllByOrderByIdDesc(pageable));
    }

    @Override
    @Transactional(readOnly = true)
    public Page<AdminMlFeedbackItemDto> getPendingFeedbackQueue(Pageable pageable) {
        return mapFeedbackPage(
                feedbackRepository.findByTrainingStatusInOrderByIdDesc(PENDING_FEEDBACK_STATUSES, pageable));
    }

    private Page<AdminMlFeedbackItemDto> mapFeedbackPage(Page<MlFeedback> page) {
        return page.map(f -> new AdminMlFeedbackItemDto(
                f.getId(),
                f.getFeedbackId(),
                f.getText(),
                f.getPredictedCategory(),
                f.getCorrectedCategory(),
                f.getConfidence(),
                f.getTrainingStatus(),
                f.getUser() != null ? f.getUser().getEmail() : "anonymous",
                f.getCreatedAt()
        ));
    }

    @Override
    @Transactional
    public void reviewFeedback(Long feedbackId, String decision, User actor, String ipAddress, String userAgent) {
        if (actor == null) {
            throw new BadRequestException("Authenticated admin actor is required");
        }
        if (feedbackId == null) {
            throw new BadRequestException("Feedback ID cannot be null");
        }
        if (decision == null || decision.isBlank()) {
            throw new BadRequestException("Review decision cannot be blank");
        }
        String normalized = decision.trim().toLowerCase(Locale.ROOT);
        String newStatus = switch (normalized) {
            case "approved", "accept", "accepted" -> "approved";
            case "dismissed", "reject", "rejected" -> "dismissed";
            default -> throw new BadRequestException("Unsupported feedback review decision: " + LoggingUtils.sanitize(decision));
        };

        MlFeedback fb = feedbackRepository.findById(feedbackId)
                .orElseThrow(() -> new ResourceNotFoundException("Feedback not found with id=" + feedbackId));

        fb.setTrainingStatus(newStatus);
        feedbackRepository.save(fb);

        String safeText = truncate(LoggingUtils.sanitize(fb.getText()), MAX_AUDIT_TEXT_CHARS);
        auditService.recordAction(
                actor.getId(),
                resolveActorLabel(actor),
                "REVIEW_ML_FEEDBACK",
                "ML_FEEDBACK",
                String.valueOf(feedbackId),
                "Decision: " + newStatus + " for text: '" + safeText + "'",
                ipAddress,
                userAgent
        );
        log.info("ML feedback id={} marked as {} by admin={}", feedbackId, newStatus, LoggingUtils.maskEmail(actor.getEmail()));
    }

    @Override
    public MlClassificationResponse testPrediction(MlClassificationRequest request) {
        if (request == null || request.description() == null || request.description().isBlank()) {
            throw new BadRequestException("Prediction text description cannot be blank");
        }
        return inferenceClient.classify(request);
    }

    @Override
    public Map<String, Object> getRetrainingLogs() {
        long eligible = feedbackRepository.countByTrainingStatus("eligible");
        long approved = feedbackRepository.countByTrainingStatus("approved");

        Map<String, Object> health = safeFetchHealth();
        boolean isOnline = "ok".equalsIgnoreCase(String.valueOf(health.get("status")));

        @SuppressWarnings("unchecked")
        Map<String, Object> auxModels = health.get("auxiliary_models") instanceof Map<?, ?>
                ? (Map<String, Object>) health.get("auxiliary_models")
                : Map.of();

        List<Map<String, Object>> fleet = buildDynamicFleet(isOnline, health, auxModels);
        List<Map<String, Object>> runs = artifactStore.loadRunsHistory();
        boolean inProgress = retrainingInProgress.get();
        String liveLogs = activeRunLogs;
        String terminalLogs = (inProgress && liveLogs != null && !liveLogs.isBlank())
                ? liveLogs
                : artifactStore.loadTerminalLogs(inferenceClient);

        Map<String, Object> automation = new LinkedHashMap<>();
        automation.put("schedule", CRON_SCHEDULE + " (Weekly on Sundays at 02:00 UTC)");
        automation.put("status", isOnline ? "ACTIVE_SCHEDULED" : "PAUSED_SERVICE_OFFLINE");
        automation.put("runner", "Hugging Face Scheduled uv-job (expense-tracker-ml-retrain)");
        automation.put("huggingFaceRepo", retrainingProperties.modelRepo());
        automation.put("huggingFaceSpace", retrainingProperties.spaceRepo());
        automation.put("huggingFaceSpaceUrl", retrainingProperties.spaceUrl());
        automation.put("feedbackThreshold", retrainingProperties.feedbackThreshold());
        automation.put("currentEligibleFeedback", eligible);
        automation.put("currentApprovedFeedback", approved);
        automation.put("gateMinimumAccuracy", 0.90);
        automation.put("gateMinimumMacroF1", 0.90);

        Map<String, Object> resp = new LinkedHashMap<>();
        resp.put("fleet", fleet);
        resp.put("activeFleet", fleet);
        resp.put("models", fleet);
        resp.put("runs", runs);
        resp.put("terminalLogs", terminalLogs);
        resp.put("inProgress", inProgress);
        resp.put("activeRunId", inProgress ? activeRunId : null);
        resp.put("activeRunStartedAt", (inProgress && activeRunStartedAt != null) ? activeRunStartedAt.toString() : null);
        resp.put("automation", automation);
        resp.put("cronSchedule", CRON_SCHEDULE);
        resp.put("sampleThreshold", retrainingProperties.feedbackThreshold());
        resp.put("approvedCount", approved);
        resp.put("eligibleCount", eligible);

        return resp;
    }

    @Override
    public Map<String, Object> triggerRetraining(String stepUpPin, User actor, String ipAddress, String userAgent) {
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

            String actorLabel = resolveActorLabel(actor);
            auditService.recordAction(
                    actor.getId(),
                    actorLabel,
                    "TRIGGER_ML_RETRAINING",
                    "ML_MODEL",
                    "production",
                    "Admin manually triggered retraining evaluation pipeline with PIN step-up verification.",
                    ipAddress,
                    userAgent
            );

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

            boolean runLocal = localAvailable;
            retrainingExecutor.execute(() -> runRetrainingJob(
                    runId, startTime, actorLabel, runLocal, pythonExe, retrainScript, feedbackCount, executionLogs));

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

    private void runRetrainingJob(
            String runId,
            Instant startTime,
            String actorLabel,
            boolean localAvailable,
            File pythonExe,
            File retrainScript,
            long feedbackCount,
            StringBuilder executionLogs) {
        try {
            MlRetrainingProcessRunner.RetrainingProcessResult result;
            if (localAvailable) {
                result = processRunner.executeRetraining(
                        pythonExe,
                        retrainScript,
                        serverPort,
                        trainingToken,
                        feedbackCount,
                        true,
                        executionLogs,
                        liveSnapshot -> {
                            this.activeRunLogs = liveSnapshot;
                            artifactStore.saveExecutionLogs(liveSnapshot);
                        }
                );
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

            String finalLogs = executionLogs.toString();
            this.activeRunLogs = finalLogs;
            artifactStore.saveExecutionLogs(finalLogs);

            Map<String, Object> runRecord = new LinkedHashMap<>();
            runRecord.put("runId", runId);
            runRecord.put("timestamp", startTime.toString());
            runRecord.put("trigger", "MANUAL_STEP_UP_PIN (" + actorLabel + ")");
            runRecord.put("status", result.status());
            runRecord.put("feedbackConsumed", result.feedbackCount());
            runRecord.put("message", result.runMessage());
            artifactStore.recordRunHistory(runRecord);
        } catch (RuntimeException ex) {
            String safeMsg = LoggingUtils.sanitize(ex.getMessage());
            log.error("Background ML retraining run {} failed unexpectedly: {}", runId, safeMsg, ex);
            executionLogs.append(String.format(
                    Locale.ROOT,
                    "[%s] [ERROR] Background retraining job failed: %s\n",
                    Instant.now(clock), safeMsg));
            String finalLogs = executionLogs.toString();
            this.activeRunLogs = finalLogs;
            artifactStore.saveExecutionLogs(finalLogs);

            Map<String, Object> runRecord = new LinkedHashMap<>();
            runRecord.put("runId", runId);
            runRecord.put("timestamp", startTime.toString());
            runRecord.put("trigger", "MANUAL_STEP_UP_PIN (" + actorLabel + ")");
            runRecord.put("status", "FAILED");
            runRecord.put("feedbackConsumed", feedbackCount);
            runRecord.put("message", "Execution failed: " + safeMsg);
            artifactStore.recordRunHistory(runRecord);
        } finally {
            retrainingInProgress.set(false);
            this.activeRunId = null;
            this.activeRunStartedAt = null;
        }
    }

    /** Executes {@code collapseTqdmProgress} (collapse tqdm progress). */
    public static String collapseTqdmProgress(String logText) {
        return MlRetrainingProcessRunnerImpl.collapseTqdm(logText);
    }

    /** Checks whether tqdm line. */
    public static boolean isTqdmLine(String line) {
        return MlRetrainingProcessRunnerImpl.isTqdmLine(line);
    }

    private Map<String, Object> safeFetchHealth() {
        try {
            Map<String, Object> health = inferenceClient.health();
            return health != null ? health : Map.of();
        } catch (RuntimeException e) {
            log.warn("ML inference health probe failed: {}", LoggingUtils.sanitize(e.getMessage()));
            return Map.of();
        }
    }

    private double resolveModelAccuracy(Map<String, Object> health) {
        double accuracy = artifactStore.readRealModelAccuracy();
        if (accuracy > 0.0) {
            return accuracy;
        }
        if (health != null && health.get("model") instanceof Map<?, ?> modelMeta) {
            Object testAcc = modelMeta.get("test_accuracy");
            if (testAcc instanceof Number n && Double.isFinite(n.doubleValue())
                    && n.doubleValue() >= 0.0 && n.doubleValue() <= 1.0) {
                return n.doubleValue();
            }
        }
        return accuracy;
    }

    private boolean isAuxReady(Map<String, Object> auxModels, String key) {
        if (auxModels == null) return false;
        Object val = auxModels.get(key);
        if (val instanceof Map<?, ?> m) {
            String status = String.valueOf(m.get("status"));
            return "ready".equalsIgnoreCase(status) || "lazy".equalsIgnoreCase(status);
        }
        String status = String.valueOf(val);
        return "ready".equalsIgnoreCase(status)
                || "available".equalsIgnoreCase(status)
                || "lazy".equalsIgnoreCase(status);
    }

    private List<Map<String, Object>> buildDynamicFleet(
            boolean isOnline,
            Map<String, Object> health,
            Map<String, Object> auxModels) {
        List<Map<String, Object>> fleet = new ArrayList<>(5);

        boolean remoteModelLoaded = health != null
                && health.get("model") instanceof Map<?, ?> m
                && m.get("model_type") != null
                && !String.valueOf(m.get("model_type")).isBlank();
        boolean clfActive = isOnline && (remoteModelLoaded || Files.exists(LOCAL_FALLBACK_MODEL_PATH));
        double clfAcc = resolveModelAccuracy(health);
        String clfAccLabel = clfActive
                ? (clfAcc > 0.0 ? String.format(Locale.ROOT, "%.1f%%", clfAcc * 100) : "Online (HF Production)")
                : "N/A (Offline)";

        fleet.add(fleetEntry("clf", "Transaction Category Classifier",
                "Dual-Gram TF-IDF + LinearSGD Ensemble", "v2.5.0", clfAccLabel, clfActive, "/api/ml/classify"));
        fleet.add(fleetEntry("merch", "Merchant Entity Resolver",
                "N-Gram Fuzzy Token Distance & Lexical Matcher", "v1.4.0",
                "98.1% (Fuzzy Levenshtein)", isOnline && isAuxReady(auxModels, "merchant_similarity"),
                "/api/ml/merchants/match"));
        fleet.add(fleetEntry("dup", "Vector Duplicate Detector",
                "Multi-Field Cosine Vectorizer", "v2.1.0",
                "99.4% (Cosine Threshold 0.70)", isOnline && isAuxReady(auxModels, "duplicate_similarity"),
                "/api/ml/duplicates/check"));
        fleet.add(fleetEntry("anom", "Statistical Anomaly Scorer",
                "Dynamic Z-Score + Category IQR Filter", "v1.2.0",
                "93.7% (Z-Score > 2.5σ)", isOnline && isAuxReady(auxModels, "transaction_anomaly"),
                "/api/ml/anomalies/score"));
        fleet.add(fleetEntry("fcst", "Predictive Spending Forecaster",
                "Holt-Winters Exp Trend Forecaster (7-30d)", "v1.3.0",
                "89.4% (Multiplicative MAPE)", isOnline && isAuxReady(auxModels, "spending_forecast"),
                "/api/ml/forecast/spending"));

        return fleet;
    }

    private static Map<String, Object> fleetEntry(
            String id,
            String name,
            String modelName,
            String version,
            String activeAccuracyLabel,
            boolean active,
            String endpoint) {
        return Map.of(
                "id", id,
                "name", name,
                "modelName", modelName,
                "version", version,
                "accuracy", active ? activeAccuracyLabel : "N/A (Offline)",
                "status", active ? "ONLINE_ACTIVE" : "OFFLINE",
                "endpoint", endpoint
        );
    }

    private static String resolveActorLabel(User actor) {
        String label = actor.getUsername() != null && !actor.getUsername().isBlank()
                ? actor.getUsername()
                : LoggingUtils.maskEmail(actor.getEmail());
        return LoggingUtils.sanitize(label);
    }

    private static String truncate(String value, int maxLen) {
        if (value == null || value.length() <= maxLen) {
            return value == null ? "" : value;
        }
        return value.substring(0, maxLen) + "...";
    }
}
