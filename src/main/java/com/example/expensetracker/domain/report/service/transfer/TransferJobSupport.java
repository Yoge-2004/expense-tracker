package com.example.expensetracker.domain.report.service.transfer;

import com.example.expensetracker.domain.report.dto.TransferJobDto;

import java.time.Instant;
import java.util.Comparator;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.Future;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Media-type constants, request parameter normalizers, and mutable in-memory job record
 * state supporting {@link TransferJobService}.
 */
final class TransferJobSupport {

    static final String XLSX_MEDIA_TYPE =
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    static final String PDF_MEDIA_TYPE = "application/pdf";
    static final String CSV_MEDIA_TYPE = "text/csv; charset=UTF-8";
    static final String JSON_MEDIA_TYPE = "application/json; charset=UTF-8";

    static final Comparator<JobRecord> NEWEST_FIRST = Comparator
            .comparing((JobRecord r) -> r.createdAt)
            .thenComparingLong(r -> r.sequence)
            .reversed();

    private TransferJobSupport() {
    }

    static String normalizeScope(String raw) {
        if (raw == null || raw.isBlank()) return "statement";
        return switch (raw.trim().toLowerCase(Locale.ROOT)) {
            case "expense", "expenses" -> "expenses";
            case "income", "incomes" -> "incomes";
            case "range", "executive" -> "range";
            case "statement", "report", "reports", "all" -> "statement";
            default -> throw new IllegalArgumentException("Unsupported export scope: " + raw);
        };
    }

    static String normalizeExportFormat(String raw) {
        if (raw == null || raw.isBlank()) return "excel";
        return switch (raw.trim().toLowerCase(Locale.ROOT)) {
            case "xlsx", "excel" -> "excel";
            case "pdf" -> "pdf";
            case "csv" -> "csv";
            case "json" -> "json";
            default -> throw new IllegalArgumentException("Unsupported export format: " + raw);
        };
    }

    static String normalizeImportKind(String raw) {
        if (raw == null || raw.isBlank()) return "expenses";
        return switch (raw.trim().toLowerCase(Locale.ROOT)) {
            case "expense", "expenses" -> "expenses";
            case "income", "incomes" -> "incomes";
            case "statement", "bank", "bank-statement" -> "statement";
            default -> throw new IllegalArgumentException("Unsupported import kind: " + raw);
        };
    }

    static String normalizeImportFormat(String rawFormat, String filename, String kind) {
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

    static final class JobRecord {
        final String jobId;
        final Long userId;
        final String type;
        final String scope;
        final String format;
        final Instant createdAt;
        final long sequence;
        final AtomicBoolean cancelled = new AtomicBoolean(false);

        volatile Future<?> future;
        String status = TransferJobService.STATUS_QUEUED;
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
                        TransferJobService.TYPE_EXPORT.equals(type)
                                && TransferJobService.STATUS_COMPLETED.equals(status)
                                && artifactBytes != null,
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
