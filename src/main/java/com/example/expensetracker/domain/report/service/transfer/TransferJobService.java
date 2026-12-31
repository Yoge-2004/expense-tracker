package com.example.expensetracker.domain.report.service.transfer;

import com.example.expensetracker.domain.expense.service.transfer.ExpenseExportService;
import com.example.expensetracker.domain.income.service.transfer.IncomeExportService;
import com.example.expensetracker.domain.report.dto.TransferJobDto;
import com.example.expensetracker.domain.report.service.executive.ExecutiveReportService;
import com.example.expensetracker.domain.report.service.statement.FinancialStatementExportService;
import com.example.expensetracker.domain.report.service.transfer.TransferJobSupport.JobRecord;
import com.example.expensetracker.domain.user.model.User;
import jakarta.annotation.PreDestroy;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.NoSuchElementException;
import java.util.Objects;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.atomic.AtomicLong;

import static com.example.expensetracker.domain.report.service.transfer.TransferJobSupport.NEWEST_FIRST;
import static com.example.expensetracker.domain.report.service.transfer.TransferJobSupport.normalizeExportFormat;
import static com.example.expensetracker.domain.report.service.transfer.TransferJobSupport.normalizeImportFormat;
import static com.example.expensetracker.domain.report.service.transfer.TransferJobSupport.normalizeImportKind;
import static com.example.expensetracker.domain.report.service.transfer.TransferJobSupport.normalizeScope;

/**
 * Manages asynchronous, resumable background export and import jobs.
 */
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
    /**
     * Maximum queued + running jobs per user. History trimming never removes active jobs, so without
     * this cap a single account could queue unbounded imports, each holding up to 15 MB in heap.
     */
    static final int MAX_ACTIVE_JOBS_PER_USER = 3;
    static final Duration ARTIFACT_TTL = Duration.ofHours(2);

    private final TransferJobRunner runner;
    private final ExecutorService executor;
    private final Clock clock;
    private final ConcurrentHashMap<String, JobRecord> jobs = new ConcurrentHashMap<>();
    private final AtomicLong jobSequence = new AtomicLong(0);

    @Autowired
    public TransferJobService(ExpenseExportService expenseExports, IncomeExportService incomeExports,
                              FinancialStatementExportService statementExports, ImportService importService,
                              ExecutiveReportService executiveReportService, ReportExportRegistry exportRegistry) {
        this(expenseExports, incomeExports, statementExports,
                importService, executiveReportService, exportRegistry,
                Executors.newFixedThreadPool(4, runnable -> {
                    Thread t = new Thread(runnable, "transfer-job-worker");
                    t.setDaemon(true);
                    return t;
                }),
                Clock.systemUTC());
    }

    TransferJobService(ExportService exportService, ImportService importService,
                       ExecutiveReportService executiveReportService, ReportExportRegistry exportRegistry,
                       ExecutorService executor, Clock clock) {
        this(exportService, exportService, exportService,
                importService, executiveReportService, exportRegistry, executor, clock);
    }

    TransferJobService(ExpenseExportService expenseExports, IncomeExportService incomeExports,
                       FinancialStatementExportService statementExports, ImportService importService,
                       ExecutiveReportService executiveReportService, ReportExportRegistry exportRegistry,
                       ExecutorService executor, Clock clock) {
        this.runner = new TransferJobRunner(expenseExports, incomeExports, statementExports,
                importService, executiveReportService, exportRegistry, clock);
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
            return 31 * Objects.hash(filename, contentType) + Arrays.hashCode(bytes);
        }

        @Override
        public String toString() {
            return "DownloadArtifact[filename=" + filename + ", contentType=" + contentType
                    + ", bytesLength=" + (bytes != null ? bytes.length : 0) + "]";
        }
    }

    public TransferJobDto submitExportJob(User user, String rawScope, String rawFormat,
                                          String from, String to, String currency) {
        runner.evictExpiredAndTrim(jobs, user.getId());
        String scope = normalizeScope(rawScope);
        String format = normalizeExportFormat(rawFormat);
        String normalizedCurrency = (currency != null && !currency.isBlank())
                ? currency.trim().toUpperCase(Locale.ROOT)
                : (user.getCurrency() != null && !user.getCurrency().isBlank()
                        ? user.getCurrency().trim().toUpperCase(Locale.ROOT) : "INR");

        Instant now = clock.instant();
        String jobId = UUID.randomUUID().toString();
        JobRecord record = new JobRecord(
                jobId, user.getId(), TYPE_EXPORT, scope, format,
                "Queued on server", now, now.plus(ARTIFACT_TTL), jobSequence.incrementAndGet());
        synchronized (this) {
            ensureActiveCapacity(user.getId());
            jobs.put(jobId, record);
        }

        record.future = executor.submit(
                () -> runner.runExportJob(record, user, scope, format, from, to, normalizedCurrency));
        runner.evictExpiredAndTrim(jobs, user.getId());
        return record.toDto();
    }

    public TransferJobDto submitImportJob(User user, String rawKind, String rawFormat, MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw new IllegalArgumentException("Import file must not be empty");
        }
        if (file.getSize() > MAX_IMPORT_BYTES) {
            throw new IllegalArgumentException("Import file exceeds the 15 MB limit");
        }
        String kind = normalizeImportKind(rawKind);
        String format = normalizeImportFormat(rawFormat, file.getOriginalFilename(), kind);

        runner.evictExpiredAndTrim(jobs, user.getId());
        // Fail fast before copying up to 15 MB into heap.
        synchronized (this) {
            ensureActiveCapacity(user.getId());
        }
        byte[] copiedBytes = readValidatedBytes(file);
        InMemoryMultipartFile stagedFile = new InMemoryMultipartFile(
                file.getName(), file.getOriginalFilename(), file.getContentType(), copiedBytes);

        Instant now = clock.instant();
        String jobId = UUID.randomUUID().toString();
        JobRecord record = new JobRecord(
                jobId, user.getId(), TYPE_IMPORT, kind, format,
                "Upload received; queued for processing", now, now.plus(ARTIFACT_TTL), jobSequence.incrementAndGet());
        record.filename = stagedFile.getOriginalFilename();
        record.sizeBytes = copiedBytes.length;
        synchronized (this) {
            ensureActiveCapacity(user.getId());
            jobs.put(jobId, record);
        }

        record.future = executor.submit(() -> runner.runImportJob(record, user, kind, format, stagedFile));
        runner.evictExpiredAndTrim(jobs, user.getId());
        return record.toDto();
    }

    /** Executes {@code listJobs} (list jobs). */
    public List<TransferJobDto> listJobs(Long userId) {
        runner.evictExpiredAndTrim(jobs, userId);
        return jobs.values().stream()
                .filter(j -> j.userId.equals(userId))
                .sorted(NEWEST_FIRST)
                .map(JobRecord::toDto)
                .toList();
    }

    /** Returns the job. */
    public TransferJobDto getJob(Long userId, String jobId) {
        runner.evictExpiredAndTrim(jobs, userId);
        return requireOwnedJob(userId, jobId).toDto();
    }

    /** Returns the download artifact. */
    public DownloadArtifact getDownloadArtifact(Long userId, String jobId) {
        runner.evictExpiredAndTrim(jobs, userId);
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
        synchronized (record.lock) {
            if (STATUS_QUEUED.equals(record.status) || STATUS_RUNNING.equals(record.status)) {
                record.status = STATUS_CANCELLED;
                record.stage = "Cancelled by user";
                record.updatedAt = clock.instant();
            }
            record.artifactBytes = null;
        }
        TransferJobDto snapshot = record.toDto();
        if (!STATUS_CANCELLED.equals(snapshot.status())) {
            // Use the record's own id: the lookup trims the caller-supplied id, so removing by the
            // raw path value could miss and leave the record in memory.
            jobs.remove(record.jobId);
        }
        return snapshot;
    }

    private void ensureActiveCapacity(Long userId) {
        long active = jobs.values().stream()
                .filter(j -> j.userId.equals(userId))
                .filter(j -> {
                    synchronized (j.lock) {
                        return STATUS_QUEUED.equals(j.status) || STATUS_RUNNING.equals(j.status);
                    }
                })
                .count();
        if (active >= MAX_ACTIVE_JOBS_PER_USER) {
            throw new IllegalStateException("You already have " + MAX_ACTIVE_JOBS_PER_USER
                    + " transfers in progress. Wait for one to finish or cancel it, then try again.");
        }
    }

    private byte[] readValidatedBytes(MultipartFile file) {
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
        return copiedBytes;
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
}
