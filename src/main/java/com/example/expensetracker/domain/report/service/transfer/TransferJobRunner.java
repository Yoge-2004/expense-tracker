package com.example.expensetracker.domain.report.service.transfer;

import com.example.expensetracker.domain.expense.service.transfer.ExpenseExportService;
import com.example.expensetracker.domain.income.service.transfer.IncomeExportService;
import com.example.expensetracker.domain.report.service.executive.ExecutiveReportData;
import com.example.expensetracker.domain.report.service.statement.FinancialStatementExportService;
import com.example.expensetracker.domain.report.service.executive.ExecutiveReportDateRange;
import com.example.expensetracker.domain.report.service.executive.ExecutiveReportService;
import com.example.expensetracker.domain.report.service.transfer.TransferJobSupport.JobRecord;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import lombok.extern.slf4j.Slf4j;
import org.springframework.web.multipart.MultipartFile;

import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.Map;

import static com.example.expensetracker.domain.report.service.transfer.TransferJobService.ARTIFACT_TTL;
import static com.example.expensetracker.domain.report.service.transfer.TransferJobService.MAX_JOBS_PER_USER;
import static com.example.expensetracker.domain.report.service.transfer.TransferJobService.STATUS_CANCELLED;
import static com.example.expensetracker.domain.report.service.transfer.TransferJobService.STATUS_COMPLETED;
import static com.example.expensetracker.domain.report.service.transfer.TransferJobService.STATUS_FAILED;
import static com.example.expensetracker.domain.report.service.transfer.TransferJobService.STATUS_QUEUED;
import static com.example.expensetracker.domain.report.service.transfer.TransferJobService.STATUS_RUNNING;
import static com.example.expensetracker.domain.report.service.transfer.TransferJobSupport.CSV_MEDIA_TYPE;
import static com.example.expensetracker.domain.report.service.transfer.TransferJobSupport.JSON_MEDIA_TYPE;
import static com.example.expensetracker.domain.report.service.transfer.TransferJobSupport.NEWEST_FIRST;
import static com.example.expensetracker.domain.report.service.transfer.TransferJobSupport.PDF_MEDIA_TYPE;
import static com.example.expensetracker.domain.report.service.transfer.TransferJobSupport.XLSX_MEDIA_TYPE;

/**
 * Executes asynchronous export/import worker tasks and manages retention eviction for {@link TransferJobService}.
 */
@Slf4j
final class TransferJobRunner {

    private final ExpenseExportService expenseExports;
    private final IncomeExportService incomeExports;
    private final FinancialStatementExportService statementExports;
    private final ImportService importService;
    private final ExecutiveReportService executiveReportService;
    private final ReportExportRegistry exportRegistry;
    private final Clock clock;

    TransferJobRunner(ExpenseExportService expenseExports, IncomeExportService incomeExports,
                      FinancialStatementExportService statementExports, ImportService importService,
                      ExecutiveReportService executiveReportService,
                      ReportExportRegistry exportRegistry, Clock clock) {
        this.expenseExports = expenseExports;
        this.incomeExports = incomeExports;
        this.statementExports = statementExports;
        this.importService = importService;
        this.executiveReportService = executiveReportService;
        this.exportRegistry = exportRegistry;
        this.clock = clock;
    }

    void runExportJob(JobRecord record, User user, String scope, String format,
                      String from, String to, String currency) {
        if (record.cancelled.get() || Thread.currentThread().isInterrupted()) {
            markCancelled(record);
            return;
        }
        updateProgress(record, STATUS_RUNNING, 15, "Collecting ledger records");
        try {
            ExportPayload payload = generateExportPayload(record, user, scope, format, from, to, currency);
            byte[] safeBytes = payload.bytes() != null ? payload.bytes() : new byte[0];
            synchronized (record.lock) {
                // Re-check under the lock: a cancel that lands after generation must not be
                // overwritten by COMPLETED (which would also resurrect the artifact bytes).
                if (record.cancelled.get() || Thread.currentThread().isInterrupted()) {
                    markCancelledLocked(record);
                    return;
                }
                record.artifactBytes = safeBytes;
                record.filename = payload.filename();
                record.contentType = payload.contentType();
                record.sizeBytes = safeBytes.length;
                record.progress = 100;
                record.status = STATUS_COMPLETED;
                record.stage = "Ready to download";
                record.updatedAt = clock.instant();
                record.expiresAt = record.updatedAt.plus(ARTIFACT_TTL);
            }
        } catch (Exception ex) {
            if (record.cancelled.get() || Thread.currentThread().isInterrupted()) {
                markCancelled(record);
                return;
            }
            log.warn("Background export job {} failed for userId={}: {}",
                    record.jobId, record.userId, LoggingUtils.sanitize(ex.getMessage()));
            markFailed(record, clientSafeMessage(ex, "Export failed"));
        }
    }

    private ExportPayload generateExportPayload(JobRecord record, User user, String scope,
                                                String format, String from, String to, String currency) {
        if ("range".equals(scope)) {
            updateProgress(record, STATUS_RUNNING, 45, "Building date-range executive report");
            ReportExportStrategy strategy = exportRegistry.findStrategy(format)
                    .orElseThrow(() -> new IllegalArgumentException("Unsupported range export format: " + format));
            ExecutiveReportDateRange range = ExecutiveReportDateRange.of(from, to);
            ExecutiveReportData data = executiveReportService.loadReportData(user, range);
            byte[] bytes = strategy.generate(data, range, currency, user.getName());
            String candidateName = strategy.filename(range);
            String filename = (candidateName != null && !candidateName.isBlank()) ? candidateName : "executive-report." + format;
            String contentType = strategy.mediaType() != null ? strategy.mediaType().toString() : "application/octet-stream";
            return new ExportPayload(bytes, filename, contentType);
        }
        if ("statement".equals(scope)) {
            updateProgress(record, STATUS_RUNNING, 45, "Generating financial statement");
            return "pdf".equals(format)
                    ? new ExportPayload(statementExports.exportFinancialStatementPdf(user, currency), "financial-statement.pdf", PDF_MEDIA_TYPE)
                    : new ExportPayload(statementExports.exportFinancialStatementExcel(user, currency), "financial-summary.xlsx", XLSX_MEDIA_TYPE);
        }
        if ("incomes".equals(scope)) {
            updateProgress(record, STATUS_RUNNING, 45, "Generating income export");
            return switch (format) {
                case "csv" -> new ExportPayload(incomeExports.exportIncomesToCsv(user), "incomes.csv", CSV_MEDIA_TYPE);
                case "json" -> new ExportPayload(incomeExports.exportIncomesToJson(user), "incomes.json", JSON_MEDIA_TYPE);
                case "pdf" -> new ExportPayload(incomeExports.exportIncomesToPdf(user, currency), "incomes.pdf", PDF_MEDIA_TYPE);
                default -> new ExportPayload(incomeExports.exportIncomesToExcel(user, currency), "incomes.xlsx", XLSX_MEDIA_TYPE);
            };
        }
        updateProgress(record, STATUS_RUNNING, 45, "Generating expense export");
        return switch (format) {
            case "csv" -> new ExportPayload(expenseExports.exportExpensesToCsv(user), "expenses.csv", CSV_MEDIA_TYPE);
            case "json" -> new ExportPayload(expenseExports.exportExpensesToJson(user), "expenses.json", JSON_MEDIA_TYPE);
            case "pdf" -> new ExportPayload(expenseExports.exportExpensesToPdf(user, currency), "expenses.pdf", PDF_MEDIA_TYPE);
            default -> new ExportPayload(expenseExports.exportExpensesToExcel(user, currency), "expenses.xlsx", XLSX_MEDIA_TYPE);
        };
    }

    void runImportJob(JobRecord record, User user, String kind, String format, MultipartFile stagedFile) {
        if (record.cancelled.get() || Thread.currentThread().isInterrupted()) {
            markCancelled(record);
            return;
        }
        updateProgress(record, STATUS_RUNNING, 25, "Validating and importing records");
        try {
            Map<String, Object> summary;
            if ("statement".equals(kind)) {
                summary = importService.reconcileBankStatement(stagedFile, user);
            } else if ("incomes".equals(kind)) {
                summary = switch (format) {
                    case "json" -> importService.importIncomesFromJson(stagedFile, user);
                    case "excel" -> importService.importIncomesFromExcel(stagedFile, user);
                    default -> importService.importIncomesFromCsv(stagedFile, user);
                };
            } else {
                summary = switch (format) {
                    case "json" -> importService.importExpensesFromJson(stagedFile, user);
                    case "excel" -> importService.importExpensesFromExcel(stagedFile, user);
                    default -> importService.importExpensesFromCsv(stagedFile, user);
                };
            }
            synchronized (record.lock) {
                if (record.cancelled.get()) {
                    markCancelledLocked(record);
                    return;
                }
                record.summary = summary != null ? Map.copyOf(summary) : Map.of();
                record.progress = 100;
                record.status = STATUS_COMPLETED;
                record.stage = "Import completed";
                record.updatedAt = clock.instant();
                record.expiresAt = record.updatedAt.plus(ARTIFACT_TTL);
            }
        } catch (Exception ex) {
            if (record.cancelled.get() || Thread.currentThread().isInterrupted()) {
                markCancelled(record);
                return;
            }
            log.warn("Background import job {} failed for userId={}: {}",
                    record.jobId, record.userId, LoggingUtils.sanitize(ex.getMessage()));
            markFailed(record, clientSafeMessage(ex, "Import failed"));
        }
    }

    void evictExpiredAndTrim(Map<String, JobRecord> jobs, Long userId) {
        Instant now = clock.instant();
        jobs.entrySet().removeIf(entry -> {
            JobRecord r = entry.getValue();
            boolean terminal = STATUS_COMPLETED.equals(r.status)
                    || STATUS_FAILED.equals(r.status)
                    || STATUS_CANCELLED.equals(r.status);
            return terminal && now.isAfter(r.expiresAt);
        });
        List<JobRecord> userJobs = jobs.values().stream()
                .filter(r -> r.userId.equals(userId))
                .sorted(NEWEST_FIRST)
                .toList();
        for (int i = MAX_JOBS_PER_USER; i < userJobs.size(); i++) {
            JobRecord old = userJobs.get(i);
            if (!STATUS_RUNNING.equals(old.status) && !STATUS_QUEUED.equals(old.status)) {
                jobs.remove(old.jobId);
            }
        }
    }

    /**
     * Only validation failures carry messages written for end users. Anything else (SQL, driver,
     * parser or I/O errors) may contain internal details and is replaced by a generic message.
     */
    static String clientSafeMessage(Exception ex, String fallback) {
        if ((ex instanceof IllegalArgumentException || ex instanceof IllegalStateException)
                && ex.getMessage() != null && !ex.getMessage().isBlank()) {
            return LoggingUtils.sanitize(ex.getMessage());
        }
        return fallback;
    }

    private void updateProgress(JobRecord record, String status, int progress, String stage) {
        synchronized (record.lock) {
            if (record.cancelled.get()) return;
            record.status = status;
            record.progress = progress;
            record.stage = stage;
            record.updatedAt = clock.instant();
        }
    }

    private void markCancelled(JobRecord record) {
        synchronized (record.lock) {
            markCancelledLocked(record);
        }
    }

    private void markCancelledLocked(JobRecord record) {
        record.status = STATUS_CANCELLED;
        record.stage = "Cancelled by user";
        record.artifactBytes = null;
        record.updatedAt = clock.instant();
    }

    private void markFailed(JobRecord record, String message) {
        synchronized (record.lock) {
            record.status = STATUS_FAILED;
            record.stage = "Failed";
            record.error = message;
            record.artifactBytes = null;
            record.updatedAt = clock.instant();
        }
    }

    private record ExportPayload(byte[] bytes, String filename, String contentType) {}
}
