package com.example.expensetracker.domain.loan.api;

import com.example.expensetracker.common.ErrorResponse;
import com.example.expensetracker.domain.loan.dto.LoanAdjustmentDto;
import com.example.expensetracker.domain.loan.dto.LoanAdjustmentRequest;
import com.example.expensetracker.domain.loan.dto.LoanMetricsDto;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.ArraySchema;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.List;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;

/** OpenAPI contract for {@link LoanAdjustmentController}. */
@Tag(
    name = "Loans & Adjustments",
    description = "Track money lent to or borrowed from peers, view net positions, and toggle settlements."
)
@SecurityRequirement(name = "BearerAuth")
public interface LoanAdjustmentApi {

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
    ResponseEntity<List<LoanAdjustmentDto>> getLoansForUser(
            @Parameter(description = "User ID", required = true, example = "1") Long userId);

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
    ResponseEntity<LoanMetricsDto> getLoanMetrics(
            @Parameter(description = "User ID", required = true, example = "1") Long userId);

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
    ResponseEntity<LoanAdjustmentDto> getLoanById(
            @Parameter(description = "Loan adjustment ID", required = true, example = "1") Long id,
            @Parameter(description = "User ID", required = true, example = "1") Long userId);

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
    ResponseEntity<LoanAdjustmentDto> createLoan(
            @Parameter(description = "User ID", required = true, example = "1") Long userId,
            LoanAdjustmentRequest request);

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
    ResponseEntity<LoanAdjustmentDto> updateLoan(
            @Parameter(description = "Loan adjustment ID", required = true, example = "1") Long id,
            @Parameter(description = "User ID", required = true, example = "1") Long userId,
            LoanAdjustmentRequest request);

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
    ResponseEntity<LoanAdjustmentDto> toggleSettleLoan(
            @Parameter(description = "Loan adjustment ID", required = true, example = "1") Long id,
            @Parameter(description = "User ID", required = true, example = "1") Long userId);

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
    ResponseEntity<Void> deleteLoan(
            @Parameter(description = "Loan adjustment ID", required = true, example = "1") Long id,
            @Parameter(description = "User ID", required = true, example = "1") Long userId);
}
