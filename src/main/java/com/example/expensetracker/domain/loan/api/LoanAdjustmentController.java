package com.example.expensetracker.domain.loan.api;

import com.example.expensetracker.common.web.HttpResponseSupport;
import com.example.expensetracker.domain.loan.dto.LoanAdjustmentDto;
import com.example.expensetracker.domain.loan.dto.LoanAdjustmentRequest;
import com.example.expensetracker.domain.loan.dto.LoanMetricsDto;
import com.example.expensetracker.domain.loan.service.LoanAdjustmentService;
import com.example.expensetracker.domain.user.security.UserSecurity;
import com.example.expensetracker.infrastructure.security.ratelimit.RateLimited;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.List;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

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
@SecurityRequirement(name = "BearerAuth")
@Slf4j
@RequiredArgsConstructor
@RestController
@RequestMapping("/api/loans")
public class LoanAdjustmentController implements LoanAdjustmentApi {

    private final LoanAdjustmentService loanAdjustmentService;
    private final UserSecurity userSecurity;

    @Override
    @Operation(summary = "List user loan adjustments")
    @ApiResponse(responseCode = "200", description = "Loan list returned")
    @GetMapping("/user/{userId}")
    public ResponseEntity<List<LoanAdjustmentDto>> getLoansForUser(@PathVariable Long userId) {
        userSecurity.validateUserAccess(userId);
        List<LoanAdjustmentDto> raw = loanAdjustmentService.getLoansForUser(userId);
        List<LoanAdjustmentDto> list = raw != null ? raw : List.of();
        log.debug("Retrieved {} loan adjustments for userId={}", list.size(), userId);
        return HttpResponseSupport.noStoreOk(list);
    }

    @Override
    @Operation(summary = "Get loan metrics")
    @ApiResponse(responseCode = "200", description = "Loan metrics returned")
    @GetMapping("/metrics/user/{userId}")
    public ResponseEntity<LoanMetricsDto> getLoanMetrics(@PathVariable Long userId) {
        userSecurity.validateUserAccess(userId);
        return HttpResponseSupport.noStoreOk(loanAdjustmentService.getLoanMetrics(userId));
    }

    @Override
    @Operation(summary = "Get loan adjustment by ID")
    @ApiResponse(responseCode = "200", description = "Loan adjustment returned")
    @GetMapping("/{id}/user/{userId}")
    public ResponseEntity<LoanAdjustmentDto> getLoanById(
            @PathVariable Long id,
            @PathVariable Long userId) {
        userSecurity.validateUserAccess(userId);
        return HttpResponseSupport.noStoreOk(loanAdjustmentService.getLoanById(id, userId));
    }

    @Override
    @Operation(summary = "Create loan adjustment")
    @ApiResponse(responseCode = "201", description = "Loan adjustment created")
    @RateLimited(key = "loan-create", maxRequests = 30, message = "Too many loan creation requests. Please try again in %d seconds.")
    @PostMapping("/user/{userId}")
    public ResponseEntity<LoanAdjustmentDto> createLoan(
            @PathVariable Long userId,
            @Valid @RequestBody LoanAdjustmentRequest request) {
        userSecurity.validateUserAccess(userId);
        LoanAdjustmentDto created = loanAdjustmentService.createLoan(request, userId);
        log.info("Created loan adjustment id={} type={} for userId={}",
                created != null ? created.id() : null, request.type(), userId);
        return HttpResponseSupport.noStoreStatus(HttpStatus.CREATED, created);
    }

    @Override
    @Operation(summary = "Update loan adjustment")
    @ApiResponse(responseCode = "200", description = "Loan adjustment updated")
    @RateLimited(key = "loan-update", maxRequests = 30, message = "Too many loan update requests. Please try again in %d seconds.")
    @PutMapping("/{id}/user/{userId}")
    public ResponseEntity<LoanAdjustmentDto> updateLoan(
            @PathVariable Long id,
            @PathVariable Long userId,
            @Valid @RequestBody LoanAdjustmentRequest request) {
        userSecurity.validateUserAccess(userId);
        LoanAdjustmentDto updated = loanAdjustmentService.updateLoan(id, request, userId);
        log.info("Updated loan adjustment id={} for userId={}", id, userId);
        return HttpResponseSupport.noStoreOk(updated);
    }

    @Override
    @Operation(summary = "Toggle loan settlement status")
    @ApiResponse(responseCode = "200", description = "Loan settlement toggled")
    @RateLimited(key = "loan-settle", maxRequests = 30, message = "Too many settlement requests. Please try again in %d seconds.")
    @PutMapping("/{id}/settle/user/{userId}")
    public ResponseEntity<LoanAdjustmentDto> toggleSettleLoan(
            @PathVariable Long id,
            @PathVariable Long userId) {
        userSecurity.validateUserAccess(userId);
        LoanAdjustmentDto toggled = loanAdjustmentService.toggleSettleLoan(id, userId);
        log.info("Toggled settlement on loan adjustment id={} for userId={}", id, userId);
        return HttpResponseSupport.noStoreOk(toggled);
    }

    @Override
    @Operation(summary = "Delete loan adjustment")
    @ApiResponse(responseCode = "204", description = "Loan adjustment deleted")
    @RateLimited(key = "loan-delete", maxRequests = 20, message = "Too many loan deletion requests. Please try again in %d seconds.")
    @DeleteMapping("/{id}/user/{userId}")
    public ResponseEntity<Void> deleteLoan(
            @PathVariable Long id,
            @PathVariable Long userId) {
        userSecurity.validateUserAccess(userId);
        loanAdjustmentService.deleteLoan(id, userId);
        log.info("Deleted loan adjustment id={} for userId={}", id, userId);
        return HttpResponseSupport.noStoreStatus(HttpStatus.NO_CONTENT).build();
    }
}
