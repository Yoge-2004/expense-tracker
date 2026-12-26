package com.example.expensetracker.domain.report.service.transfer;

import com.example.expensetracker.domain.expense.service.transfer.ExpenseExportService;
import com.example.expensetracker.domain.income.service.IncomeExportService;
import com.example.expensetracker.domain.report.dto.TransferJobDto;
import com.example.expensetracker.domain.report.service.statement.FinancialStatementExportService;
import com.example.expensetracker.domain.report.service.executive.ExecutiveReportData;
import com.example.expensetracker.domain.report.service.executive.ExecutiveReportDateRange;
import com.example.expensetracker.domain.report.service.executive.ExecutiveReportService;
import com.example.expensetracker.domain.user.model.User;
import jakarta.annotation.PreDestroy;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Arrays;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.NoSuchElementException;
import java.util.Objects;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicLong;

/**
 * Manages asynchronous, resumable background export and import jobs.
 *
 * <p>Decouples heavy Excel/PDF/CSV generation and file ingestion from HTTP request lifecycles
 * so closing the browser tab or mobile app never wastes CPU work or drops the result.
 * Completed export artifacts are retained in bounded memory for {@link #ARTIFACT_TTL} and
 * automatically evicted to prevent unbounded memory growth.</p>
 */
@Slf4j
@Service
public class TransferJobService {

    public static final String TYPE_EXPORT = "EXPORT";
    public static final String TYPE_IMPORT = "IMPORT";

    public static final String STATUS_QUEUED = "QUEUED";
    public static final String STATUS_RUNNING = "RUNNING";
    public static final String STATUS_COMPLETED = "COMPLETED";
    public static final String STATUS_FAILED = "FAILED";
    public static final String STATUS_CANCELLED = "CANCELLED";

    public static final long MAX_IMPORT_BYTES = 15L * 1024L * 1024L; // 15 MiB
    static final int MAX_JOBS_PER_USER = 20;
    static final Duration ARTIFACT_TTL = Duration.ofHours(2);

    private static final String XLSX_MEDIA_TYPE =
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    private static final String PDF_MEDIA_TYPE = "application/pdf";
    private static final String CSV_MEDIA_TYPE = "text/csv; charset=UTF-8";
    private static final String JSON_MEDIA_TYPE = "application/json; charset=UTF-8";

    private final ExportService exportService;
    private final ImportService importService;
    private final ExecutiveReportService executiveReportService;
    private final ReportExportRegistry exportRegistry;
    private final ExecutorService executor;
    private final Clock clock;

    private static final Comparator<JobRecord> NEWEST_FIRST = Comparator
            .comparing((JobRecord r) -> r.createdAt)
            .thenComparingLong(r -> r.sequence)
            .reversed();

    private final ConcurrentHashMap<String, JobRecord> jobs = new ConcurrentHashMap<>();
    private final AtomicLong jobSequence = new AtomicLong(0);

    @Autowired
    public TransferJobService(ExpenseExportService expenseExports,
                              IncomeExportService incomeExports,
                              FinancialStatementExportService statementExports,
                              ImportService importService,
                              ExecutiveReportService executiveReportService,
                              ReportExportRegistry exportRegistry) {
        this(new ExportServiceImpl(expenseExports, incomeExports, statementExports),
                importService, executiveReportService, exportRegistry,
                Executors.newFixedThreadPool(4, runnable -> {
                    Thread t = new Thread(runnable, "transfer-job-worker");
                    t.setDaemon(true);
                    return t;
                }),
                Clock.systemUTC());
    }

    TransferJobService(ExportService exportService,
                       ImportService importService,
                       ExecutiveReportService executiveReportService,
                       ReportExportRegistry exportRegistry,
                       ExecutorService executor,
                       Clock clock) {
        this.exportService = exportService;
        this.importService = importService;
        this.executiveReportService = executiveReportService;
        this.exportRegistry = exportRegistry;
        this.executor = executor;
        this.clock = clock;
    }

    /** Executes {@code shutdown} (shutdown). */
    @PreDestroy
    public void shutdown() {
        executor.shutdownNow();
        jobs.clear();
    }

    public record DownloadArtifact(String filename, String contentType, byte[] bytes) {
        @Override
        public boolean equals(Object other) {
            return other instanceof DownloadArtifact that
                    && Objects.equals(filename, that.filename)
                    && Objects.equals(contentType, that.contentType)
                    && Arrays.equals(bytes, that.bytes);
        }

        @Override
        public int hashCode() {
            int result = Objects.hash(filename, contentType);
            return 31 * result + Arrays.hashCode(bytes);
        }

        @Override
        public String toString() {
            return "DownloadArtifact[filename=" + filename
                    + ", contentType=" + contentType
                    + ", bytesLength=" + (bytes != null ? bytes.length : 0) + "]";
        }
    }

    public TransferJobDto submitExportJob(User user,
                                          String rawScope,
                                          String rawFormat,
                                          String from,
                                          String to,
                                          String currency) {
        evictExpiredAndTrim(user.getId());
        String scope = normalizeScope(rawScope);
        String format = normalizeExportFormat(rawFormat);
        String normalizedCurrency = (currency != null && !currency.isBlank())
                ? currency.trim().toUpperCase(Locale.ROOT)
                : (user.getCurrency() != null && !user.getCurrency().isBlank()
                        ? user.getCurrency().trim().toUpperCase(Locale.ROOT)
                        : "INR");

        Instant now = clock.instant();
        String jobId = UUID.randomUUID().toString();
        JobRecord record = new JobRecord(
                jobId, user.getId(), TYPE_EXPORT, scope, format,
                "Queued on server", now, now.plus(ARTIFACT_TTL), jobSequence.incrementAndGet());
        jobs.put(jobId, record);

        Future<?> future = executor.submit(() -> runExportJob(record, user, scope, format, from, to, normalizedCurrency));
        record.future = future;
        evictExpiredAndTrim(user.getId());
        return record.toDto();
    }

    public TransferJobDto submitImportJob(User user,
                                          String rawKind,
                                          String rawFormat,
                                          MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw new IllegalArgumentException("Import file must not be empty");
        }
        if (file.getSize() > MAX_IMPORT_BYTES) {
            throw new IllegalArgumentException("Import file exceeds the 15 MB limit");
        }
        String kind = normalizeImportKind(rawKind);
        String format = normalizeImportFormat(rawFormat, file.getOriginalFilename(), kind);

        byte[] copiedBytes;
        try {
            copiedBytes = file.getBytes();
        } catch (IOException ex) {
            throw new IllegalArgumentException("Failed to read uploaded import file", ex);
        }
        if (copiedBytes.length == 0) {
            throw new IllegalArgumentException("Import file must not be empty");
        }
        if (copiedBytes.length > MAX_IMPORT_BYTES) {
            throw new IllegalArgumentException("Import file exceeds the 15 MB limit");
        }

        evictExpiredAndTrim(user.getId());
        InMemoryMultipartFile stagedFile = new InMemoryMultipartFile(
                file.getName(), file.getOriginalFilename(), file.getContentType(), copiedBytes);

        Instant now = clock.instant();
        String jobId = UUID.randomUUID().toString();
        JobRecord record = new JobRecord(
                jobId, user.getId(), TYPE_IMPORT, kind, format,
                "Upload received; queued for processing", now, now.plus(ARTIFACT_TTL), jobSequence.incrementAndGet());
        record.filename = stagedFile.getOriginalFilename();
        record.sizeBytes = copiedBytes.length;
        jobs.put(jobId, record);

        Future<?> future = executor.submit(() -> runImportJob(record, user, kind, format, stagedFile));
        record.future = future;
        evictExpiredAndTrim(user.getId());
        return record.toDto();
    }

    /** Executes {@code listJobs} (list jobs). */
    public List<TransferJobDto> listJobs(Long userId) {
        evictExpiredAndTrim(userId);
        return jobs.values().stream()
                .filter(j -> j.userId.equals(userId))
                .sorted(NEWEST_FIRST)
                .map(JobRecord::toDto)
                .toList();
    }

    /** Returns the job. */
    public TransferJobDto getJob(Long userId, String jobId) {
        evictExpiredAndTrim(userId);
        return requireOwnedJob(userId, jobId).toDto();
    }

    /** Returns the download artifact. */
    public DownloadArtifact getDownloadArtifact(Long userId, String jobId) {
        evictExpiredAndTrim(userId);
        JobRecord record = requireOwnedJob(userId, jobId);
        if (!TYPE_EXPORT.equals(record.type)) {
            throw new IllegalArgumentException("Only export jobs produce downloadable files");
        }
        if (!STATUS_COMPLETED.equals(record.status) || record.artifactBytes == null) {
            throw new IllegalStateException("Export file is not ready for download");
        }
        return new DownloadArtifact(record.filename, record.contentType, record.artifactBytes);
    }

    /** Executes {@code cancelOrDeleteJob} (cancel or delete job). */
    public TransferJobDto cancelOrDeleteJob(Long userId, String jobId) {
        JobRecord record = requireOwnedJob(userId, jobId);
        record.cancelled.set(true);
        Future<?> f = record.future;
        if (f != null && !f.isDone()) {
            f.cancel(true);
        }
        synchronized (record) {
            if (STATUS_QUEUED.equals(record.status) || STATUS_RUNNING.equals(record.status)) {
                record.status = STATUS_CANCELLED;
                record.stage = "Cancelled by user";
                record.updatedAt = clock.instant();
            }
            record.artifactBytes = null;
        }
        TransferJobDto snapshot = record.toDto();
        if (!STATUS_CANCELLED.equals(snapshot.status())) {
            jobs.remove(jobId);
        }
        return snapshot;
    }

    private void runExportJob(JobRecord record,
                              User user,
                              String scope,
                              String format,
                              String from,
                              String to,
                              String currency) {
        if (record.cancelled.get() || Thread.currentThread().isInterrupted()) {
            markCancelled(record);
            return;
        }
        updateProgress(record, STATUS_RUNNING, 15, "Collecting ledger records");
        try {
            byte[] bytes;
            String filename;
            String contentType;

            if ("range".equals(scope)) {
                updateProgress(record, STATUS_RUNNING, 45, "Building date-range executive report");
                ReportExportStrategy strategy = exportRegistry.findStrategy(format)
                        .orElseThrow(() -> new IllegalArgumentException("Unsupported range export format: " + format));
                ExecutiveReportDateRange range = ExecutiveReportDateRange.of(from, to);
                ExecutiveReportData data = executiveReportService.loadReportData(user, range);
                bytes = strategy.generate(data, range, currency, user.getName());
                String candidateName = strategy.filename(range);
                filename = (candidateName != null && !candidateName.isBlank())
                        ? candidateName
                        : "executive-report." + format;
                contentType = strategy.mediaType() != null
                        ? strategy.mediaType().toString()
                        : "application/octet-stream";
            } else if ("statement".equals(scope)) {
                updateProgress(record, STATUS_RUNNING, 45, "Generating financial statement");
                if ("pdf".equals(format)) {
                    bytes = exportService.exportFinancialStatementPdf(user, currency);
                    filename = "financial-statement.pdf";
                    contentType = PDF_MEDIA_TYPE;
                } else {
                    bytes = exportService.exportFinancialStatementExcel(user, currency);
                    filename = "financial-summary.xlsx";
                    contentType = XLSX_MEDIA_TYPE;
                }
            } else if ("incomes".equals(scope)) {
                updateProgress(record, STATUS_RUNNING, 45, "Generating income export");
                switch (format) {
                    case "csv" -> {
                        bytes = exportService.exportIncomesToCsv(user);
                        filename = "incomes.csv";
                        contentType = CSV_MEDIA_TYPE;
                    }
                    case "json" -> {
                        bytes = exportService.exportIncomesToJson(user);
                        filename = "incomes.json";
                        contentType = JSON_MEDIA_TYPE;
                    }
                    case "pdf" -> {
                        bytes = exportService.exportIncomesToPdf(user, currency);
                        filename = "incomes.pdf";
                        contentType = PDF_MEDIA_TYPE;
                    }
                    default -> {
                        bytes = exportService.exportIncomesToExcel(user, currency);
                        filename = "incomes.xlsx";
                        contentType = XLSX_MEDIA_TYPE;
                    }
                }
            } else {
                updateProgress(record, STATUS_RUNNING, 45, "Generating expense export");
                switch (format) {
                    case "csv" -> {
                        bytes = exportService.exportExpensesToCsv(user);
                        filename = "expenses.csv";
                        contentType = CSV_MEDIA_TYPE;
                    }
                    case "json" -> {
                        bytes = exportService.exportExpensesToJson(user);
                        filename = "expenses.json";
                        contentType = JSON_MEDIA_TYPE;
                    }
                    case "pdf" -> {
                        bytes = exportService.exportExpensesToPdf(user, currency);
                        filename = "expenses.pdf";
                        contentType = PDF_MEDIA_TYPE;
                    }
                    default -> {
                        bytes = exportService.exportExpensesToExcel(user, currency);
                        filename = "expenses.xlsx";
                        contentType = XLSX_MEDIA_TYPE;
                    }
                }
            }

            if (record.cancelled.get() || Thread.currentThread().isInterrupted()) {
                markCancelled(record);
                return;
            }
            byte[] safeBytes = bytes != null ? bytes : new byte[0];
            synchronized (record.lock) {
                record.artifactBytes = safeBytes;
                record.filename = filename;
                record.contentType = contentType;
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
            log.warn("Background export job {} failed for userId={}: {}", record.jobId, record.userId, ex.getMessage());
            markFailed(record, ex.getMessage() != null ? ex.getMessage() : "Export failed");
        }
    }

    private void runImportJob(JobRecord record,
                              User user,
                              String kind,
                              String format,
                              MultipartFile stagedFile) {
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

            if (record.cancelled.get()) {
                markCancelled(record);
                return;
            }
            synchronized (record.lock) {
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
            log.warn("Background import job {} failed for userId={}: {}", record.jobId, record.userId, ex.getMessage());
            markFailed(record, ex.getMessage() != null ? ex.getMessage() : "Import failed");
        }
    }

    private JobRecord requireOwnedJob(Long userId, String jobId) {
        if (jobId == null || jobId.isBlank()) {
            throw new IllegalArgumentException("Job ID is required");
        }
        JobRecord record = jobs.get(jobId.trim());
        if (record == null || !record.userId.equals(userId)) {
            throw new NoSuchElementException("Transfer job not found");
        }
        return record;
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
            record.status = STATUS_CANCELLED;
            record.stage = "Cancelled by user";
            record.artifactBytes = null;
            record.updatedAt = clock.instant();
        }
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

    private void evictExpiredAndTrim(Long userId) {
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
        if (userJobs.size() > MAX_JOBS_PER_USER) {
            for (int i = MAX_JOBS_PER_USER; i < userJobs.size(); i++) {
                JobRecord old = userJobs.get(i);
                if (!STATUS_RUNNING.equals(old.status) && !STATUS_QUEUED.equals(old.status)) {
                    jobs.remove(old.jobId);
                }
            }
        }
    }

    private static String normalizeScope(String raw) {
        if (raw == null || raw.isBlank()) return "statement";
        return switch (raw.trim().toLowerCase(Locale.ROOT)) {
            case "expense", "expenses" -> "expenses";
            case "income", "incomes" -> "incomes";
            case "range", "executive" -> "range";
            case "statement", "report", "reports", "all" -> "statement";
            default -> throw new IllegalArgumentException("Unsupported export scope: " + raw);
        };
    }

    private static String normalizeExportFormat(String raw) {
        if (raw == null || raw.isBlank()) return "excel";
        return switch (raw.trim().toLowerCase(Locale.ROOT)) {
            case "xlsx", "excel" -> "excel";
            case "pdf" -> "pdf";
            case "csv" -> "csv";
            case "json" -> "json";
            default -> throw new IllegalArgumentException("Unsupported export format: " + raw);
        };
    }

    private static String normalizeImportKind(String raw) {
        if (raw == null || raw.isBlank()) return "expenses";
        return switch (raw.trim().toLowerCase(Locale.ROOT)) {
            case "expense", "expenses" -> "expenses";
            case "income", "incomes" -> "incomes";
            case "statement", "bank", "bank-statement" -> "statement";
            default -> throw new IllegalArgumentException("Unsupported import kind: " + raw);
        };
    }

    private static String normalizeImportFormat(String rawFormat, String filename, String kind) {
        if ("statement".equals(kind)) return "statement";
        String candidate = rawFormat;
        if ((candidate == null || candidate.isBlank()) && filename != null) {
            String lower = filename.toLowerCase(Locale.ROOT);
            if (lower.endsWith(".json")) candidate = "json";
            else if (lower.endsWith(".xlsx") || lower.endsWith(".xls")) candidate = "excel";
            else candidate = "csv";
        }
        if (candidate == null || candidate.isBlank()) return "csv";
        return switch (candidate.trim().toLowerCase(Locale.ROOT)) {
            case "json" -> "json";
            case "xlsx", "xls", "excel" -> "excel";
            case "csv" -> "csv";
            default -> throw new IllegalArgumentException("Unsupported import format: " + candidate);
        };
    }

    private static final class JobRecord {
        final String jobId;
        final Long userId;
        final String type;
        final String scope;
        final String format;
        final Instant createdAt;
        final long sequence;
        final AtomicBoolean cancelled = new AtomicBoolean(false);

        volatile Future<?> future;
        String status = STATUS_QUEUED;
        int progress = 0;
        String stage;
        String filename;
        String contentType;
        long sizeBytes;
        byte[] artifactBytes;
        final Object lock = new Object();
        Map<String, Object> summary = Map.of();
        String error;
        Instant updatedAt;
        Instant expiresAt;

        JobRecord(String jobId, Long userId, String type, String scope, String format,
                  String stage, Instant createdAt, Instant expiresAt, long sequence) {
            this.jobId = jobId;
            this.userId = userId;
            this.type = type;
            this.scope = scope;
            this.format = format;
            this.stage = stage;
            this.createdAt = createdAt;
            this.updatedAt = createdAt;
            this.expiresAt = expiresAt;
            this.sequence = sequence;
        }

        TransferJobDto toDto() {
            synchronized (lock) {
                return new TransferJobDto(
                        jobId,
                        userId,
                        type,
                        scope,
                        format,
                        status,
                        progress,
                        stage,
                        filename,
                        contentType,
                        sizeBytes,
                        TYPE_EXPORT.equals(type) && STATUS_COMPLETED.equals(status) && artifactBytes != null,
                        summary,
                        error,
                        createdAt,
                        updatedAt,
                        expiresAt
                );
            }
        }
    }
}
