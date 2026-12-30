package com.example.expensetracker.domain.emailalert.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;

/** Request, response, and internal parser DTOs for Universal IMAP email transaction alerts. */
public final class EmailAlertDtos {

    private EmailAlertDtos() {}

    public record ConnectImapRequest(
        @NotBlank @Email @Size(max = 180) String emailAddress,
        @NotBlank @Size(max = 120) String imapHost,
        @Min(1) @Max(65535) Integer imapPort,
        @NotBlank @Size(min = 4, max = 180) String appPassword,
        Boolean enabled
    ) {}

    public record EmailAlertStatusResponse(
        boolean connected,
        boolean enabled,
        String emailAddress,
        String imapHost,
        Integer imapPort,
        Instant lastSyncedAt,
        String lastSyncError,
        long alertsCapturedTotal
    ) {}

    public record EmailSyncResultResponse(
        int messagesScanned,
        int transactionsRecorded,
        int duplicatesSkipped,
        Instant syncedAt,
        String error
    ) {}

    public record ParsedEmailTransaction(
        String direction,
        BigDecimal amount,
        String currency,
        String merchant,
        String referenceId,
        LocalDate transactionDate,
        String messageIdHash,
        String fingerprint
    ) {}
}
