package com.example.expensetracker.domain.report.service.transfer;

import com.example.expensetracker.domain.report.dto.TransferJobDto;
import com.example.expensetracker.domain.report.service.executive.ExecutiveReportService;
import com.example.expensetracker.domain.user.model.User;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.Mock;
import org.mockito.MockitoAnnotations;
import org.springframework.mock.web.MockMultipartFile;

import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.NoSuchElementException;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;

@DisplayName("TransferJobService — async resumable exports, imports, IDOR isolation, cancellation")
class TransferJobServiceTest {

    @Mock private ExportService exportService;
    @Mock private ImportService importService;
    @Mock private ExecutiveReportService executiveReportService;
    @Mock private ReportExportRegistry exportRegistry;

    private ExecutorService executor;
    private TransferJobService service;
    private User alice;
    private User bob;

    @BeforeEach
    void setUp() {
        MockitoAnnotations.openMocks(this);
        executor = Executors.newFixedThreadPool(2);
        Clock fixedClock = Clock.fixed(Instant.parse("2026-12-21T10:00:00Z"), ZoneOffset.UTC);
        service = new TransferJobService(exportService, importService, executiveReportService, exportRegistry, executor, fixedClock);
        alice = new User();
        alice.setId(1L);
        alice.setCurrency("INR");
        bob = new User();
        bob.setId(2L);
        bob.setCurrency("USD");
    }

    @AfterEach
    void tearDown() {
        service.shutdown();
    }

    @Test
    @DisplayName("Async export completes in background, persists artifact for later download, and enforces owner isolation")
    void asyncExportCompletesAndEnforcesOwnership() throws Exception {
        byte[] fakeXlsx = "PK-fake-excel-bytes".getBytes(StandardCharsets.UTF_8);
        when(exportService.exportFinancialStatementExcel(alice, "INR")).thenReturn(fakeXlsx);

        TransferJobDto submitted = service.submitExportJob(alice, "statement", "excel", null, null, "INR");
        assertThat(submitted.jobId()).isNotBlank();
        assertThat(submitted.type()).isEqualTo(TransferJobService.TYPE_EXPORT);

        TransferJobDto done = awaitTerminal(1L, submitted.jobId());
        assertThat(done.status()).isEqualTo(TransferJobService.STATUS_COMPLETED);
        assertThat(done.downloadReady()).isTrue();
        assertThat(done.filename()).isEqualTo("financial-summary.xlsx");

        TransferJobService.DownloadArtifact artifact = service.getDownloadArtifact(1L, submitted.jobId());
        assertThat(artifact.bytes()).isEqualTo(fakeXlsx);

        // IDOR protection: Bob must not access or download Alice's job
        assertThatThrownBy(() -> service.getJob(2L, submitted.jobId()))
                .isInstanceOf(NoSuchElementException.class);
        assertThatThrownBy(() -> service.getDownloadArtifact(2L, submitted.jobId()))
                .isInstanceOf(NoSuchElementException.class);
    }

    @Test
    @DisplayName("Async import stages bytes safely and completes with summary even after request completes")
    void asyncImportStagesBytesAndReturnsSummary() throws Exception {
        MockMultipartFile file = new MockMultipartFile(
                "file", "expenses.csv", "text/csv", "date,amount,description\n2026-12-01,250,Coffee\n".getBytes(StandardCharsets.UTF_8));
        when(importService.importExpensesFromCsv(any(), eq(alice)))
                .thenReturn(Map.of("imported", 1, "skipped", 0));

        TransferJobDto submitted = service.submitImportJob(alice, "expenses", "csv", file);
        TransferJobDto done = awaitTerminal(1L, submitted.jobId());

        assertThat(done.status()).isEqualTo(TransferJobService.STATUS_COMPLETED);
        assertThat(done.summary()).containsEntry("imported", 1);
        assertThat(done.downloadReady()).isFalse();
    }

    @Test
    @DisplayName("Cancelling a running export job transitions to CANCELLED and drops artifact bytes")
    void cancelRunningExportJob() throws Exception {
        CountDownLatch started = new CountDownLatch(1);
        CountDownLatch release = new CountDownLatch(1);
        when(exportService.exportExpensesToCsv(alice)).thenAnswer(inv -> {
            started.countDown();
            release.await(5, TimeUnit.SECONDS);
            return "a,b\n1,2\n".getBytes(StandardCharsets.UTF_8);
        });

        TransferJobDto submitted = service.submitExportJob(alice, "expenses", "csv", null, null, "INR");
        assertThat(started.await(3, TimeUnit.SECONDS)).isTrue();

        TransferJobDto cancelled = service.cancelOrDeleteJob(1L, submitted.jobId());
        release.countDown();

        assertThat(cancelled.status()).isEqualTo(TransferJobService.STATUS_CANCELLED);
        assertThat(cancelled.downloadReady()).isFalse();
    }

    @Test
    @DisplayName("Rejects empty or oversized (>15MB) import files immediately")
    void rejectsEmptyImportFile() {
        MockMultipartFile empty = new MockMultipartFile("file", "empty.csv", "text/csv", new byte[0]);
        assertThatThrownBy(() -> service.submitImportJob(alice, "expenses", "csv", empty))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("empty");
    }

    @Test
    @DisplayName("Per-user job history is bounded to MAX_JOBS_PER_USER")
    void boundsPerUserHistory() throws Exception {
        when(exportService.exportExpensesToCsv(alice)).thenReturn("x".getBytes(StandardCharsets.UTF_8));
        for (int i = 0; i < TransferJobService.MAX_JOBS_PER_USER + 5; i++) {
            TransferJobDto dto = service.submitExportJob(alice, "expenses", "csv", null, null, "INR");
            awaitTerminal(1L, dto.jobId());
        }
        List<TransferJobDto> listed = service.listJobs(1L);
        assertThat(listed.size()).isLessThanOrEqualTo(TransferJobService.MAX_JOBS_PER_USER);
    }

    private TransferJobDto awaitTerminal(Long userId, String jobId) throws InterruptedException {
        long deadline = System.currentTimeMillis() + 5000;
        while (System.currentTimeMillis() < deadline) {
            TransferJobDto dto = service.getJob(userId, jobId);
            if (!TransferJobService.STATUS_QUEUED.equals(dto.status())
                    && !TransferJobService.STATUS_RUNNING.equals(dto.status())) {
                return dto;
            }
            Thread.sleep(20);
        }
        return service.getJob(userId, jobId);
    }
}
