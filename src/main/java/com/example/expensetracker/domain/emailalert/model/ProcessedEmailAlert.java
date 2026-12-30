package com.example.expensetracker.domain.emailalert.model;

import com.example.expensetracker.domain.user.model.User;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
import java.math.BigDecimal;
import java.time.Instant;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/**
 * Idempotency ledger preventing duplicate expense/income creation across IMAP re-syncs
 * and cross-channel captures (SMS, push notifications, and bank alert emails).
 */
@Entity
@Table(
    name = "processed_email_alerts",
    uniqueConstraints = {
        @UniqueConstraint(name = "uk_email_alert_user_msg", columnNames = {"user_id", "message_id_hash"})
    },
    indexes = {
        @Index(name = "idx_email_alert_user_ref", columnList = "user_id, reference_id"),
        @Index(name = "idx_email_alert_user_fp", columnList = "user_id, fingerprint")
    }
)
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ProcessedEmailAlert {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false)
    private User user;

    @Column(name = "message_id_hash", nullable = false, length = 64)
    private String messageIdHash;

    @Column(name = "reference_id", length = 64)
    private String referenceId;

    @Column(name = "fingerprint", nullable = false, length = 64)
    private String fingerprint;

    @Column(name = "direction", nullable = false, length = 10)
    private String direction;

    @Column(name = "amount", nullable = false, precision = 10, scale = 2)
    private BigDecimal amount;

    @Column(name = "expense_id")
    private Long expenseId;

    @Column(name = "income_id")
    private Long incomeId;

    @Column(name = "processed_at", nullable = false)
    private Instant processedAt;
}
