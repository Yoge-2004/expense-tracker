package com.example.expensetracker.domain.income.api;

import com.example.expensetracker.common.ErrorResponse;
import com.example.expensetracker.domain.income.dto.CashFlowSummaryDto;
import com.example.expensetracker.domain.income.dto.IncomeDto;
import com.example.expensetracker.domain.income.dto.IncomeRequest;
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

/** OpenAPI contract for {@link IncomeController}. */
@Tag(
    name = "Income",
    description = "Manage user income entries and compute monthly cash-flow and savings-rate metrics."
)
@SecurityRequirement(name = "BearerAuth")
public interface IncomeApi {

    @Operation(summary = "Create income record", description = "Records a new income entry for the authenticated user.")
    @ApiResponses({
        @ApiResponse(responseCode = "201", description = "Income recorded",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = IncomeDto.class))),
        @ApiResponse(responseCode = "400", description = "Validation failed or user not found",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "401", description = "Unauthorized",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Forbidden — caller cannot create income for another user",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "429", description = "Too many income creation requests",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class)))
    })
    ResponseEntity<IncomeDto> createIncome(
            @Parameter(description = "User ID", required = true, example = "1") Long userId,
            IncomeRequest request);

    @Operation(summary = "Get user incomes", description = "Retrieves all recorded income entries for the user.")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "List of incomes",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                array = @ArraySchema(schema = @Schema(implementation = IncomeDto.class)))),
        @ApiResponse(responseCode = "400", description = "User not found",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "401", description = "Unauthorized",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Forbidden — caller cannot view another user's incomes",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class)))
    })
    ResponseEntity<List<IncomeDto>> getUserIncomes(
            @Parameter(description = "User ID", required = true, example = "1") Long userId);

    @Operation(summary = "Update income", description = "Updates an existing income entry owned by the user.")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Income updated",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = IncomeDto.class))),
        @ApiResponse(responseCode = "400", description = "Validation failed, user not found, or income not found",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "401", description = "Unauthorized",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Forbidden — caller cannot modify another user's income",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "429", description = "Too many income update requests",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class)))
    })
    ResponseEntity<IncomeDto> updateIncome(
            @Parameter(description = "Income ID", required = true, example = "1") Long incomeId,
            @Parameter(description = "User ID", required = true, example = "1") Long userId,
            IncomeRequest request);

    @Operation(summary = "Delete income", description = "Permanently removes an income record owned by the user.")
    @ApiResponses({
        @ApiResponse(responseCode = "204", description = "Income deleted"),
        @ApiResponse(responseCode = "400", description = "User or income not found",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "401", description = "Unauthorized",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Forbidden — caller cannot delete another user's income",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "429", description = "Too many income deletion requests",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class)))
    })
    ResponseEntity<Void> deleteIncome(
            @Parameter(description = "Income ID", required = true, example = "1") Long incomeId,
            @Parameter(description = "User ID", required = true, example = "1") Long userId);

    @Operation(summary = "Get monthly cash flow summary",
        description = "Computes total income, expenses, net savings, and savings rate for the specified year and month.")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Cash flow summary",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = CashFlowSummaryDto.class))),
        @ApiResponse(responseCode = "400", description = "Invalid year/month or user not found",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "401", description = "Unauthorized",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Forbidden — caller cannot view another user's summary",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class)))
    })
    ResponseEntity<CashFlowSummaryDto> getCashFlowSummary(
            @Parameter(description = "User ID", required = true, example = "1") Long userId,
            @Parameter(description = "Calendar year (1970-2100, defaults to current UTC year)", example = "2026") Integer year,
            @Parameter(description = "Calendar month (1-12, defaults to current UTC month)", example = "8") Integer month);
}
