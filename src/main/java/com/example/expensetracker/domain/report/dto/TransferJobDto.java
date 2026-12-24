package com.example.expensetracker.domain.report.dto;

import io.swagger.v3.oas.annotations.media.Schema;

import java.time.Instant;
import java.util.Map;

/**
 * Immutable status snapshot of an asynchronous background export or import job.
 * Survives browser tab closures, app kills, and network drops so users can
 * inspect progress or download completed exports whenever they return.
 */
@Schema(description = "Status and metadata for a background export or import job")
public record TransferJobDto(
        String jobId,
        Long userId,
        String type,
        String scope,
        String format,
        String status,
        int progress,
        String stage,
        String filename,
        String contentType,
        long sizeBytes,
        boolean downloadReady,
        Map<String, Object> summary,
        String error,
        Instant createdAt,
        Instant updatedAt,
        Instant expiresAt
) {
}
