package com.example.expensetracker.domain.user.model;

import jakarta.persistence.*;
import lombok.*;
import java.time.LocalDateTime;



/**
 * Persisted short-lived WebAuthn ceremony challenge bound to registration, login, or recovery flows.
 */
@Entity
@Table(name = "webauthn_challenges", indexes = {
    @Index(name = "idx_webauthn_challenge_expires", columnList = "expires_at"),
    @Index(name = "idx_webauthn_challenge_user", columnList = "user_id")
})
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class WebAuthnChallenge {
    @Id
    @Column(length = 64)
    private String id;

    @Column(name = "user_id")
    private Long userId;

    @Column(name = "ceremony", nullable = false, length = 20)
    private String ceremony;

    @Column(name = "request_json", nullable = false, columnDefinition = "TEXT")
    private String requestJson;

    @Column(name = "expires_at", nullable = false)
    private LocalDateTime expiresAt;
}
