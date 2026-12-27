package com.example.expensetracker.domain.admin.service.ml;


import com.example.expensetracker.domain.admin.service.ml.artifact.MlArtifactStore;
import com.example.expensetracker.domain.admin.service.ml.retrain.AdminMlRetrainingCoordinator;
import com.example.expensetracker.domain.admin.service.ml.retrain.MlRetrainingProcessRunner;
import com.example.expensetracker.domain.admin.service.ml.retrain.MlRetrainingProcessRunnerImpl;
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
import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.concurrent.Executor;

/**
 * Implementation of {@link AdminMlGovernanceService} connecting live ML services,
 * training manifests, and the step-up PIN-protected automated retraining pipeline.
 * Delegates fleet telemetry to {@link AdminMlFleetBuilder} and retraining execution
 * to {@link AdminMlRetrainingCoordinator}.
 */
@Slf4j
@Service
public class AdminMlGovernanceServiceImpl implements AdminMlGovernanceService {

    private static final List<String> PENDING_FEEDBACK_STATUSES = List.of("pending", "eligible");
    private static final int DEFAULT_SERVER_PORT = 8080;
    private static final int MAX_AUDIT_TEXT_CHARS = 120;

    private final MlFeedbackRepository feedbackRepository;
    private final MlInferenceClient inferenceClient;
    private final AdminAuditService auditService;
    private final MlArtifactStore artifactStore;
    private final MlRetrainingProperties retrainingProperties;
    private final AdminMlFleetBuilder fleetBuilder;
    private final AdminMlRetrainingCoordinator retrainingCoordinator;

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
        this(feedbackRepository, inferenceClient, auditService, stepUpPinVerifier,
                processRunner, artifactStore, retrainingProperties, clock, trainingToken, serverPort,
                task -> Thread.ofVirtual().name("ml-retraining-job").start(task));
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
        StepUpPinVerifier validPinVerifier = Objects.requireNonNull(stepUpPinVerifier, "StepUpPinVerifier must not be null");
        MlRetrainingProcessRunner validRunner = Objects.requireNonNull(processRunner, "MlRetrainingProcessRunner must not be null");
        this.artifactStore = Objects.requireNonNull(artifactStore, "MlArtifactStore must not be null");
        this.retrainingProperties = Objects.requireNonNull(retrainingProperties, "MlRetrainingProperties must not be null");
        Clock resolvedClock = clock != null ? clock : Clock.systemUTC();
        String resolvedToken = trainingToken != null ? trainingToken : "";
        int resolvedPort = (serverPort > 0 && serverPort <= 65535) ? serverPort : DEFAULT_SERVER_PORT;
        Executor resolvedExecutor = retrainingExecutor != null
                ? retrainingExecutor
                : task -> Thread.ofVirtual().name("ml-retraining-job").start(task);

        this.fleetBuilder = new AdminMlFleetBuilder(this.inferenceClient, this.artifactStore, this.retrainingProperties);
        this.retrainingCoordinator = new AdminMlRetrainingCoordinator(
                this.feedbackRepository, this.inferenceClient, this.auditService, validPinVerifier,
                validRunner, this.artifactStore, resolvedClock, resolvedToken, resolvedPort, resolvedExecutor);
    }

    @Override
    public AdminMlStatsDto getModelStats() {
        long total = feedbackRepository.count();
        long eligible = feedbackRepository.countByTrainingStatus("eligible");
        long reviewed = feedbackRepository.countByTrainingStatus("approved")
                + feedbackRepository.countByTrainingStatus("dismissed");

        Map<String, Object> health = fleetBuilder.safeFetchHealth();
        String status = fleetBuilder.isOnline(health) ? "ONLINE" : "OFFLINE";
        String activeModel = fleetBuilder.resolveActiveModelName(health);
        double accuracy = fleetBuilder.resolveModelAccuracy(health);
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
                f.getId(), f.getFeedbackId(), f.getText(), f.getPredictedCategory(),
                f.getCorrectedCategory(), f.getConfidence(), f.getTrainingStatus(),
                f.getUser() != null ? f.getUser().getEmail() : "anonymous", f.getCreatedAt()));
    }

    @Override
    @Transactional
    public void reviewFeedback(Long feedbackId, String decision, User actor, String ipAddress, String userAgent) {
        if (actor == null) throw new BadRequestException("Authenticated admin actor is required");
        if (feedbackId == null) throw new BadRequestException("Feedback ID cannot be null");
        if (decision == null || decision.isBlank()) throw new BadRequestException("Review decision cannot be blank");

        String newStatus = switch (decision.trim().toLowerCase(Locale.ROOT)) {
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
                actor.getId(), resolveActorLabel(actor), "REVIEW_ML_FEEDBACK", "ML_FEEDBACK",
                String.valueOf(feedbackId), "Decision: " + newStatus + " for text: '" + safeText + "'",
                ipAddress, userAgent);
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

        Map<String, Object> health = fleetBuilder.safeFetchHealth();
        boolean isOnline = fleetBuilder.isOnline(health);
        List<Map<String, Object>> fleet = fleetBuilder.buildDynamicFleet(isOnline, health);
        List<Map<String, Object>> runs = artifactStore.loadRunsHistory();
        boolean inProgress = retrainingCoordinator.isInProgress();
        String liveLogs = retrainingCoordinator.getActiveRunLogs();
        String terminalLogs = (inProgress && liveLogs != null && !liveLogs.isBlank())
                ? liveLogs
                : artifactStore.loadTerminalLogs(inferenceClient);
        Instant startedAt = retrainingCoordinator.getActiveRunStartedAt();

        Map<String, Object> resp = new LinkedHashMap<>();
        resp.put("fleet", fleet);
        resp.put("activeFleet", fleet);
        resp.put("models", fleet);
        resp.put("runs", runs);
        resp.put("terminalLogs", terminalLogs);
        resp.put("inProgress", inProgress);
        resp.put("activeRunId", inProgress ? retrainingCoordinator.getActiveRunId() : null);
        resp.put("activeRunStartedAt", (inProgress && startedAt != null) ? startedAt.toString() : null);
        resp.put("automation", fleetBuilder.buildAutomationMetadata(isOnline, eligible, approved));
        resp.put("cronSchedule", AdminMlFleetBuilder.CRON_SCHEDULE);
        resp.put("sampleThreshold", retrainingProperties.feedbackThreshold());
        resp.put("approvedCount", approved);
        resp.put("eligibleCount", eligible);
        return resp;
    }

    @Override
    public Map<String, Object> triggerRetraining(String stepUpPin, User actor, String ipAddress, String userAgent) {
        String actorLabel = actor != null ? resolveActorLabel(actor) : "";
        return retrainingCoordinator.triggerRetraining(stepUpPin, actor, actorLabel, ipAddress, userAgent);
    }

    /** Collapses carriage-return tqdm progress output into clean log lines. */
    public static String collapseTqdmProgress(String logText) {
        return MlRetrainingProcessRunnerImpl.collapseTqdm(logText);
    }

    /** Checks whether a log line represents tqdm progress output. */
    public static boolean isTqdmLine(String line) {
        return MlRetrainingProcessRunnerImpl.isTqdmLine(line);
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
