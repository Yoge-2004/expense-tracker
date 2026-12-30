package com.example.expensetracker.domain.emailalert.api;

import com.example.expensetracker.common.web.HttpResponseSupport;
import com.example.expensetracker.domain.emailalert.dto.EmailAlertDtos.ConnectImapRequest;
import com.example.expensetracker.domain.emailalert.dto.EmailAlertDtos.EmailAlertStatusResponse;
import com.example.expensetracker.domain.emailalert.dto.EmailAlertDtos.EmailSyncResultResponse;
import com.example.expensetracker.domain.emailalert.service.EmailAlertService;
import com.example.expensetracker.domain.user.security.UserSecurity;
import com.example.expensetracker.infrastructure.security.ratelimit.RateLimited;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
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

/**
 * REST API managing per-user Universal IMAP email transaction alert connections and manual syncs.
 */
@Tag(name = "Email Alerts", description = "Universal IMAP read-only bank transaction alert sync.")
@SecurityRequirement(name = "BearerAuth")
@RequiredArgsConstructor
@RestController
@RequestMapping("/api/email-alerts/user/{userId}")
public class EmailAlertController {

    private final EmailAlertService emailAlertService;
    private final UserSecurity userSecurity;

    @Operation(summary = "Get Universal IMAP connection status")
    @ApiResponse(responseCode = "200", description = "Email alert connection status retrieved")
    @GetMapping(value = "/status", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<EmailAlertStatusResponse> getStatus(@PathVariable Long userId) {
        userSecurity.validateUserAccess(userId);
        return HttpResponseSupport.noStoreOk(emailAlertService.getStatus(userId));
    }

    @Operation(summary = "Connect or update a Universal IMAP mailbox")
    @ApiResponse(responseCode = "200", description = "Email alert mailbox connected or updated")
    @RateLimited(key = "email-alerts-connect", maxRequests = 15)
    @PutMapping(value = "/connect", consumes = MediaType.APPLICATION_JSON_VALUE, produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<EmailAlertStatusResponse> connect(
            @PathVariable Long userId,
            @Valid @RequestBody ConnectImapRequest request) {
        userSecurity.validateUserAccess(userId);
        return HttpResponseSupport.noStoreOk(emailAlertService.connect(userId, request));
    }

    @Operation(summary = "Disconnect and delete stored IMAP credentials")
    @ApiResponse(responseCode = "204", description = "Email alert mailbox disconnected")
    @RateLimited(key = "email-alerts-disconnect", maxRequests = 15)
    @DeleteMapping(value = "/disconnect")
    public ResponseEntity<Void> disconnect(@PathVariable Long userId) {
        userSecurity.validateUserAccess(userId);
        emailAlertService.disconnect(userId);
        return ResponseEntity.noContent().build();
    }

    @Operation(summary = "Trigger an immediate read-only IMAP alert sync")
    @ApiResponse(responseCode = "200", description = "IMAP sync completed")
    @RateLimited(key = "email-alerts-sync", maxRequests = 10)
    @PostMapping(value = "/sync", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<EmailSyncResultResponse> syncNow(@PathVariable Long userId) {
        userSecurity.validateUserAccess(userId);
        return HttpResponseSupport.noStoreOk(emailAlertService.syncForUser(userId));
    }
}
