package com.example.expensetracker.domain.loan.api;

import com.example.expensetracker.common.ErrorResponse;
import com.example.expensetracker.domain.loan.dto.LoanAdjustmentDto;
import com.example.expensetracker.domain.loan.dto.LoanAdjustmentRequest;
import com.example.expensetracker.domain.loan.dto.LoanMetricsDto;
import com.example.expensetracker.domain.loan.service.LoanAdjustmentService;
import com.example.expensetracker.domain.user.security.UserSecurity;
import com.example.expensetracker.infrastructure.security.RateLimited;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.ArraySchema;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * REST controller managing peer loans, friend adjustments, net debt metrics, and settlements.
 *
 * <p>Rate-limits all write endpoints, logs non-PII boundary events, and emits
 * {@code Cache-Control: no-store} and {@code X-Content-Type-Options: nosniff} headers.</p>
 */
@Tag(
    name = "Loans & Adjustments",
    description = "Track money lent to or borrowed from peers, view net positions, and toggle settlements."
)
@Slf4j
@RequiredArgsConstructor
@SecurityRequirement(name = "BearerAuth")
@RestController
@RequestMapping("/api/loans")
public class LoanAdjustmentController {

    private static final String CACHE_CONTROL_NO_STORE = "no-store";
    private static final String PRAGMA_NO_CACHE = "no-cache";
    private static final String NOSNIFF_HEADER = "X-Content-Type-Options";
    private static final String NOSNIFF_VALUE = "nosniff";

    private final LoanAdjustmentService loanAdjustmentService;
    private final UserSecurity userSecurity;

    @Operation(summary = "Get all loans and friend adjustments for a user")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "List of loan adjustments",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                array = @ArraySchema(schema = @Schema(implementation = LoanAdjustmentDto.class)))),
        @ApiResponse(responseCode = "401", description = "Unauthorized",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Forbidden — caller cannot read another user's loans",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class)))
    })
    @GetMapping("/user/{userId}")
    public ResponseEntity<List<LoanAdjustmentDto>> getLoansForUser(
            @Parameter(description = "User ID", required = true, example = "1")
            @PathVariable Long userId) {
        userSecurity.validateUserAccess(userId);
        List<LoanAdjustmentDto> raw = loanAdjustmentService.getLoansForUser(userId);
        List<LoanAdjustmentDto> list = raw != null ? raw : List.of();
        log.debug("Retrieved {} loan adjustments for userId={}", list.size(), userId);
        return noStoreResponse(HttpStatus.OK, list);
    }

    @Operation(summary = "Get loan and adjustment metrics for a user")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Loan metrics",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = LoanMetricsDto.class))),
        @ApiResponse(responseCode = "401", description = "Unauthorized",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Forbidden — caller cannot read another user's metrics",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class)))
    })
    @GetMapping("/metrics/user/{userId}")
    public ResponseEntity<LoanMetricsDto> getLoanMetrics(
            @Parameter(description = "User ID", required = true, example = "1")
            @PathVariable Long userId) {
        userSecurity.validateUserAccess(userId);
        LoanMetricsDto metrics = loanAdjustmentService.getLoanMetrics(userId);
        return noStoreResponse(HttpStatus.OK, metrics);
    }

    @Operation(summary = "Get a single loan adjustment by ID")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Loan adjustment",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = LoanAdjustmentDto.class))),
        @ApiResponse(responseCode = "401", description = "Unauthorized",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Forbidden — caller cannot read another user's loan",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "404", description = "Loan adjustment not found",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class)))
    })
    @GetMapping("/{id}/user/{userId}")
    public ResponseEntity<LoanAdjustmentDto> getLoanById(
            @Parameter(description = "Loan adjustment ID", required = true, example = "1")
            @PathVariable Long id,
            @Parameter(description = "User ID", required = true, example = "1")
            @PathVariable Long userId) {
        userSecurity.validateUserAccess(userId);
        LoanAdjustmentDto dto = loanAdjustmentService.getLoanById(id, userId);
        return noStoreResponse(HttpStatus.OK, dto);
    }

    @Operation(summary = "Create a new peer loan or friend adjustment")
    @ApiResponses({
        @ApiResponse(responseCode = "201", description = "Loan adjustment created",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = LoanAdjustmentDto.class))),
        @ApiResponse(responseCode = "400", description = "Validation failed",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "401", description = "Unauthorized",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Forbidden — caller cannot create loans for another user",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "429", description = "Too many loan creation requests",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class)))
    })
    @RateLimited(key = "loan-create", maxRequests = 30, windowSeconds = 60,
            message = "Too many loan creation requests. Please try again in %d seconds.")
    @PostMapping("/user/{userId}")
    public ResponseEntity<LoanAdjustmentDto> createLoan(
            @Parameter(description = "User ID", required = true, example = "1")
            @PathVariable Long userId,
            @Valid @RequestBody LoanAdjustmentRequest request) {
        userSecurity.validateUserAccess(userId);
        LoanAdjustmentDto created = loanAdjustmentService.createLoan(request, userId);
        log.info("Created loan adjustment id={} type={} for userId={}",
                created != null ? created.id() : null, request.type(), userId);
        return noStoreResponse(HttpStatus.CREATED, created);
    }

    @Operation(summary = "Update an existing peer loan or friend adjustment")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Loan adjustment updated",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = LoanAdjustmentDto.class))),
        @ApiResponse(responseCode = "400", description = "Validation failed",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "401", description = "Unauthorized",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Forbidden — caller cannot update another user's loan",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "404", description = "Loan adjustment not found",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "429", description = "Too many loan update requests",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class)))
    })
    @RateLimited(key = "loan-update", maxRequests = 30, windowSeconds = 60,
            message = "Too many loan update requests. Please try again in %d seconds.")
    @PutMapping("/{id}/user/{userId}")
    public ResponseEntity<LoanAdjustmentDto> updateLoan(
            @Parameter(description = "Loan adjustment ID", required = true, example = "1")
            @PathVariable Long id,
            @Parameter(description = "User ID", required = true, example = "1")
            @PathVariable Long userId,
            @Valid @RequestBody LoanAdjustmentRequest request) {
        userSecurity.validateUserAccess(userId);
        LoanAdjustmentDto updated = loanAdjustmentService.updateLoan(id, request, userId);
        log.info("Updated loan adjustment id={} for userId={}", id, userId);
        return noStoreResponse(HttpStatus.OK, updated);
    }

    @Operation(summary = "Toggle settlement status of a loan or friend adjustment")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Settlement status toggled",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = LoanAdjustmentDto.class))),
        @ApiResponse(responseCode = "401", description = "Unauthorized",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Forbidden — caller cannot settle another user's loan",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "404", description = "Loan adjustment not found",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "429", description = "Too many settlement requests",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class)))
    })
    @RateLimited(key = "loan-settle", maxRequests = 30, windowSeconds = 60,
            message = "Too many settlement requests. Please try again in %d seconds.")
    @PutMapping("/{id}/settle/user/{userId}")
    public ResponseEntity<LoanAdjustmentDto> toggleSettleLoan(
            @Parameter(description = "Loan adjustment ID", required = true, example = "1")
            @PathVariable Long id,
            @Parameter(description = "User ID", required = true, example = "1")
            @PathVariable Long userId) {
        userSecurity.validateUserAccess(userId);
        LoanAdjustmentDto toggled = loanAdjustmentService.toggleSettleLoan(id, userId);
        log.info("Toggled settlement on loan adjustment id={} for userId={}", id, userId);
        return noStoreResponse(HttpStatus.OK, toggled);
    }

    @Operation(summary = "Delete a loan adjustment record")
    @ApiResponses({
        @ApiResponse(responseCode = "204", description = "Loan adjustment deleted"),
        @ApiResponse(responseCode = "401", description = "Unauthorized",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Forbidden — caller cannot delete another user's loan",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "404", description = "Loan adjustment not found",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "429", description = "Too many loan deletion requests",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class)))
    })
    @RateLimited(key = "loan-delete", maxRequests = 20, windowSeconds = 60,
            message = "Too many loan deletion requests. Please try again in %d seconds.")
    @DeleteMapping("/{id}/user/{userId}")
    public ResponseEntity<Void> deleteLoan(
            @Parameter(description = "Loan adjustment ID", required = true, example = "1")
            @PathVariable Long id,
            @Parameter(description = "User ID", required = true, example = "1")
            @PathVariable Long userId) {
        userSecurity.validateUserAccess(userId);
        loanAdjustmentService.deleteLoan(id, userId);
        log.info("Deleted loan adjustment id={} for userId={}", id, userId);
        return noStoreNoContent();
    }

    private static <T> ResponseEntity<T> noStoreResponse(HttpStatus status, T body) {
        return ResponseEntity.status(status)
                .header(HttpHeaders.CACHE_CONTROL, CACHE_CONTROL_NO_STORE)
                .header(HttpHeaders.PRAGMA, PRAGMA_NO_CACHE)
                .header(NOSNIFF_HEADER, NOSNIFF_VALUE)
                .body(body);
    }

    private static ResponseEntity<Void> noStoreNoContent() {
        return ResponseEntity.noContent()
                .header(HttpHeaders.CACHE_CONTROL, CACHE_CONTROL_NO_STORE)
                .header(HttpHeaders.PRAGMA, PRAGMA_NO_CACHE)
                .header(NOSNIFF_HEADER, NOSNIFF_VALUE)
                .build();
    }
}
