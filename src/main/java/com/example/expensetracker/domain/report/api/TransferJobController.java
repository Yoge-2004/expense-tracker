package com.example.expensetracker.domain.report.api;

import com.example.expensetracker.common.web.HttpResponseSupport;
import com.example.expensetracker.domain.report.dto.TransferJobDto;
import com.example.expensetracker.domain.report.service.transfer.TransferJobService;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.security.UserSecurity;
import com.example.expensetracker.domain.user.service.profile.UserProfileService;
import com.example.expensetracker.infrastructure.security.ratelimit.RateLimited;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.util.List;

/**
 * REST endpoints for asynchronous, resumable background export and import jobs.
 *
 * <p>Clients receive HTTP 202 immediately so closing the browser tab or mobile app
 * never aborts server-side work. Completed export files can be downloaded anytime
 * within the retention window from {@code GET /api/transfers/user/{userId}/jobs/{jobId}/download}.</p>
 */
@Tag(
    name = "Background Transfers",
    description = "Asynchronous, resumable export and import jobs that survive app or browser closures."
)
@RequiredArgsConstructor
@SecurityRequirement(name = "BearerAuth")
@RestController
@RequestMapping("/api/transfers")
public class TransferJobController {

    private final TransferJobService transferJobService;
    private final UserProfileService userProfileService;
    private final UserSecurity userSecurity;

    @Operation(summary = "Queue a background export job")
    @ApiResponse(responseCode = "202", description = "Export job accepted and queued")
    @RateLimited(key = "transfer-export-submit", maxRequests = 15, message = "Too many export jobs queued. Please try again in %d seconds.")
    @PostMapping("/user/{userId}/exports")
    public ResponseEntity<TransferJobDto> submitExport(
            @PathVariable Long userId,
            @RequestParam(defaultValue = "statement") String scope,
            @RequestParam(defaultValue = "excel") String format,
            @RequestParam(required = false) String from,
            @RequestParam(required = false) String to,
            @RequestParam(required = false) String currency) {
        userSecurity.validateUserAccess(userId);
        User user = requireUser(userId);
        TransferJobDto job = transferJobService.submitExportJob(user, scope, format, from, to, currency);
        return ResponseEntity.status(HttpStatus.ACCEPTED)
                .header(HttpHeaders.CACHE_CONTROL, "no-store")
                .body(job);
    }

    @Operation(summary = "Queue a background import job")
    @ApiResponse(responseCode = "202", description = "Import job accepted and queued")
    @RateLimited(key = "transfer-import-submit", maxRequests = 15, message = "Too many import jobs queued. Please try again in %d seconds.")
    @PostMapping(value = "/user/{userId}/imports", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<TransferJobDto> submitImport(
            @PathVariable Long userId,
            @RequestParam(defaultValue = "expenses") String kind,
            @RequestParam(required = false) String format,
            @RequestParam("file") MultipartFile file) {
        userSecurity.validateUserAccess(userId);
        User user = requireUser(userId);
        TransferJobDto job = transferJobService.submitImportJob(user, kind, format, file);
        return ResponseEntity.status(HttpStatus.ACCEPTED)
                .header(HttpHeaders.CACHE_CONTROL, "no-store")
                .body(job);
    }

    /** Handles HTTP GET {@code /user/{userId}/jobs} to list jobs. */
    @Operation(summary = "List recent background export and import jobs for a user")
    @ApiResponse(responseCode = "200", description = "List of recent transfer jobs")
    @GetMapping("/user/{userId}/jobs")
    public ResponseEntity<List<TransferJobDto>> listJobs(@PathVariable Long userId) {
        userSecurity.validateUserAccess(userId);
        return HttpResponseSupport.noStoreOk().body(transferJobService.listJobs(userId));
    }

    /** Handles HTTP GET {@code /user/{userId}/jobs/{jobId}} to get job. */
    @Operation(summary = "Get status of a specific background transfer job")
    @ApiResponse(responseCode = "200", description = "Transfer job status snapshot")
    @GetMapping("/user/{userId}/jobs/{jobId}")
    public ResponseEntity<TransferJobDto> getJob(@PathVariable Long userId, @PathVariable String jobId) {
        userSecurity.validateUserAccess(userId);
        return HttpResponseSupport.noStoreOk().body(transferJobService.getJob(userId, jobId));
    }

    /** Handles HTTP GET {@code /user/{userId}/jobs/{jobId}/download} to download export. */
    @Operation(summary = "Download the completed file from a background export job")
    @ApiResponse(responseCode = "200", description = "Completed export file payload")
    @GetMapping("/user/{userId}/jobs/{jobId}/download")
    public ResponseEntity<byte[]> downloadExport(@PathVariable Long userId, @PathVariable String jobId) {
        userSecurity.validateUserAccess(userId);
        TransferJobService.DownloadArtifact artifact = transferJobService.getDownloadArtifact(userId, jobId);
        MediaType mediaType = artifact.contentType() != null
                ? MediaType.parseMediaType(artifact.contentType())
                : MediaType.APPLICATION_OCTET_STREAM;
        return HttpResponseSupport.noStoreOk()
                .header(HttpHeaders.CONTENT_DISPOSITION,
                        ContentDisposition.attachment().filename(artifact.filename()).build().toString())
                .contentType(mediaType)
                .contentLength(artifact.bytes().length)
                .body(artifact.bytes());
    }

    /** Handles HTTP DELETE {@code /user/{userId}/jobs/{jobId}} to cancel or delete job. */
    @Operation(summary = "Cancel a running transfer job or dismiss a completed job artifact")
    @ApiResponse(responseCode = "200", description = "Cancelled or dismissed job snapshot")
    @DeleteMapping("/user/{userId}/jobs/{jobId}")
    public ResponseEntity<TransferJobDto> cancelOrDeleteJob(@PathVariable Long userId, @PathVariable String jobId) {
        userSecurity.validateUserAccess(userId);
        return HttpResponseSupport.noStoreOk().body(transferJobService.cancelOrDeleteJob(userId, jobId));
    }

    private User requireUser(Long userId) {
        return userProfileService.findById(userId)
                .orElseThrow(() -> new IllegalArgumentException("User not found"));
    }
}
