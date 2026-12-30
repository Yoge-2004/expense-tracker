package com.example.expensetracker.domain.emailalert.model;

import com.example.expensetracker.common.BaseEntity;
import com.example.expensetracker.domain.user.model.User;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.OneToOne;
import jakarta.persistence.Table;
import java.time.Instant;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/**
 * Per-user Universal IMAP connection configuration for read-only bank alert ingestion.
 *
 * <p>Stores only the AES-256-GCM encrypted app password alongside mailbox cursor state
 * ({@code lastUid}, {@code lastSyncedAt}) so background polling fetches only new alerts.</p>
 */
@Entity
@Table(
    name = "email_alert_connections",
    indexes = {
        @Index(name = "idx_email_conn_enabled", columnList = "enabled")
    }
)
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class EmailAlertConnection extends BaseEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @OneToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false, unique = true)
    private User user;

    @Column(name = "email_address", nullable = false, length = 180)
    private String emailAddress;

    @Column(name = "imap_host", nullable = false, length = 120)
    private String imapHost;

    @Builder.Default
    @Column(name = "imap_port", nullable = false)
    private Integer imapPort = 993;

    @Column(name = "encrypted_app_password", nullable = false, length = 512)
    private String encryptedAppPassword;

    @Builder.Default
    @Column(name = "enabled", nullable = false)
    private Boolean enabled = true;

    @Builder.Default
    @Column(name = "last_uid", nullable = false)
    private Long lastUid = 0L;

    @Column(name = "last_synced_at")
    private Instant lastSyncedAt;

    @Column(name = "last_sync_error", length = 255)
    private String lastSyncError;

    @Builder.Default
    @Column(name = "alerts_captured_total", nullable = false)
    private Long alertsCapturedTotal = 0L;
}
