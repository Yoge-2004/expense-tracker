package com.example.expensetracker.domain.admin.service.ml;


import com.example.expensetracker.domain.admin.service.ml.artifact.MlArtifactStore;
import com.example.expensetracker.domain.admin.service.ml.retrain.MlRetrainingProcessRunner;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.example.expensetracker.domain.admin.config.MlRetrainingProperties;
import com.example.expensetracker.domain.admin.dto.ml.AdminMlStatsDto;
import com.example.expensetracker.domain.admin.service.audit.AdminAuditService;
import com.example.expensetracker.domain.ai.model.MlFeedback;
import com.example.expensetracker.domain.ai.repository.MlFeedbackRepository;
import com.example.expensetracker.domain.ai.service.MlInferenceClient;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.security.StepUpPinVerifier;
import com.example.expensetracker.infrastructure.exception.BadRequestException;
import java.io.File;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

@DisplayName("AdminMlGovernanceServiceImpl")
class AdminMlGovernanceServiceImplTest {

    private static final Clock FIXED_CLOCK = Clock.fixed(Instant.parse("2026-12-21T02:00:00Z"), ZoneOffset.UTC);

    private MlFeedbackRepository feedbackRepository;
    private MlInferenceClient inferenceClient;
    private AdminAuditService auditService;
    private StepUpPinVerifier stepUpPinVerifier;
    private MlRetrainingProcessRunner processRunner;
    private MlArtifactStore artifactStore;
    private AdminMlGovernanceServiceImpl service;

    @BeforeEach
    void setUp() {
        feedbackRepository = mock(MlFeedbackRepository.class);
        inferenceClient = mock(MlInferenceClient.class);
        auditService = mock(AdminAuditService.class);
        stepUpPinVerifier = mock(StepUpPinVerifier.class);
        processRunner = mock(MlRetrainingProcessRunner.class);
        artifactStore = mock(MlArtifactStore.class);
        MlRetrainingProperties props = new MlRetrainingProperties(
                50, 1800L, 2L, true, "", "org/model", "org/space", "https://huggingface.co/spaces/org/space", "artifacts");
        service = new AdminMlGovernanceServiceImpl(
                feedbackRepository,
                inferenceClient,
                auditService,
                stepUpPinVerifier,
                processRunner,
                artifactStore,
                props,
                FIXED_CLOCK,
                "token",
                8080);
    }

    @Test
    @DisplayName("getModelStats gracefully reports OFFLINE when inferenceClient.health() throws")
    void getModelStatsSurvivesHealthFailure() {
        when(feedbackRepository.count()).thenReturn(10L);
        when(feedbackRepository.countByTrainingStatus("eligible")).thenReturn(4L);
        when(feedbackRepository.countByTrainingStatus("approved")).thenReturn(3L);
        when(feedbackRepository.countByTrainingStatus("dismissed")).thenReturn(1L);
        when(inferenceClient.health()).thenThrow(new RuntimeException("timeout"));
        when(artifactStore.readRealModelAccuracy()).thenReturn(0.95);

        AdminMlStatsDto stats = service.getModelStats();
        assertEquals("OFFLINE", stats.status());
        assertEquals(0.95, stats.averageConfidence(), 0.001);
        assertEquals(10L, stats.totalFeedbackCount());
    }

    @Test
    @DisplayName("reviewFeedback rejects null actor and sanitizes feedback text in audit log")
    void reviewFeedbackValidatesActorAndSanitizesAudit() {
        assertThrows(BadRequestException.class,
                () -> service.reviewFeedback(1L, "approved", null, "127.0.0.1", "UA"));

        User actor = new User();
        actor.setId(99L);
        actor.setUsername("admin");
        actor.setEmail("admin@example.com");

        MlFeedback fb = new MlFeedback();
        fb.setId(7L);
        fb.setText("Coffee\r\nFAKE_LOG_INJECTION");
        when(feedbackRepository.findById(7L)).thenReturn(Optional.of(fb));

        service.reviewFeedback(7L, "approveD", actor, "127.0.0.1", "UA");

        assertEquals("approved", fb.getTrainingStatus());
        verify(auditService).recordAction(
                eq(99L),
                eq("admin"),
                eq("REVIEW_ML_FEEDBACK"),
                eq("ML_FEEDBACK"),
                eq("7"),
                contains("Coffee"),
                eq("127.0.0.1"),
                eq("UA"));
    }

    @Test
    @DisplayName("triggerRetraining validates pythonExe and retrainScript BEFORE recording audit entry")
    void triggerRetrainingPreflightsBeforeAudit() {
        User actor = new User();
        actor.setId(1L);
        actor.setEmail("admin@example.com");

        when(processRunner.resolvePythonExecutable()).thenReturn(null);
        assertThrows(BadRequestException.class,
                () -> service.triggerRetraining("123456", actor, "127.0.0.1", "UA"));
        verify(auditService, never()).recordAction(
                anyLong(), anyString(), anyString(), anyString(), anyString(), anyString(), anyString(), anyString());

        when(processRunner.resolvePythonExecutable()).thenReturn(new File("python3"));
        when(processRunner.resolveRetrainScript()).thenReturn(new File("non-existent-retrain.py"));
        BadRequestException ex = assertThrows(BadRequestException.class,
                () -> service.triggerRetraining("123456", actor, "127.0.0.1", "UA"));
        assertTrue(ex.getMessage().contains("retrain.py"));
        verify(auditService, never()).recordAction(
                any(), any(), any(), any(), any(), any(), any(), any());
    }

    @Test
    @DisplayName("triggerRetraining runs asynchronously, exposes live logs via getRetrainingLogs, and records history on completion")
    void triggerRetrainingStreamsLiveLogsAsynchronously() throws Exception {
        User actor = new User();
        actor.setId(1L);
        actor.setUsername("superadmin");
        actor.setEmail("admin@example.com");

        File fakeScript = File.createTempFile("retrain-", ".py");
        fakeScript.deleteOnExit();
        when(processRunner.resolvePythonExecutable()).thenReturn(new File("python3"));
        when(processRunner.resolveRetrainScript()).thenReturn(fakeScript);
        when(feedbackRepository.countByTrainingStatusIn(any())).thenReturn(166L);
        when(artifactStore.loadRunsHistory()).thenReturn(java.util.List.of());

        java.util.concurrent.CountDownLatch started = new java.util.concurrent.CountDownLatch(1);
        java.util.concurrent.CountDownLatch release = new java.util.concurrent.CountDownLatch(1);

        when(processRunner.executeRetraining(
                any(), any(), eq(8080), eq("token"), eq(166L), eq(true), any(), any()))
                .thenAnswer(inv -> {
                    @SuppressWarnings("unchecked")
                    java.util.function.Consumer<String> onLog = inv.getArgument(7);
                    onLog.accept("[2026-12-21T02:00:01Z] Duplicate similarity:  64%|██████▎   | 7/11 [11:32<06:30, 97.58s/stage]");
                    started.countDown();
                    release.await(5, java.util.concurrent.TimeUnit.SECONDS);
                    return new MlRetrainingProcessRunner.RetrainingProcessResult(
                            true, "COMPLETED_PROMOTED", "Promoted candidate", 166L);
                });

        java.util.Map<String, Object> triggerResp = service.triggerRetraining("123456", actor, "127.0.0.1", "UA");
        assertEquals(true, triggerResp.get("success"));
        assertEquals("RUNNING", triggerResp.get("status"));
        assertEquals(true, triggerResp.get("inProgress"));

        assertTrue(started.await(5, java.util.concurrent.TimeUnit.SECONDS));
        java.util.Map<String, Object> liveLogs = service.getRetrainingLogs();
        assertEquals(true, liveLogs.get("inProgress"));
        assertEquals(triggerResp.get("runId"), liveLogs.get("activeRunId"));
        assertTrue(String.valueOf(liveLogs.get("terminalLogs")).contains("Duplicate similarity:  64%"));

        release.countDown();
        for (int i = 0; i < 40 && Boolean.TRUE.equals(service.getRetrainingLogs().get("inProgress")); i++) {
            Thread.sleep(25);
        }
        assertEquals(false, service.getRetrainingLogs().get("inProgress"));
        verify(inferenceClient).reloadModels();
        verify(artifactStore).recordRunHistory(any());
    }
}
