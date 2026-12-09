package com.example.expensetracker.domain.user.repository;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import java.util.List;
import java.util.Optional;

import com.example.expensetracker.domain.user.model.WebAuthnCredential;



/**
 * Spring Data JPA repository for stored {@link WebAuthnCredential} passkey records.
 */
@SuppressWarnings("unused")
public interface WebAuthnCredentialRepository extends JpaRepository<WebAuthnCredential, Long> {
    List<WebAuthnCredential> findByUserId(Long userId);
    Optional<WebAuthnCredential> findByCredentialId(String credentialId);
    List<WebAuthnCredential> findAllByUserHandle(String userHandle);
    Optional<WebAuthnCredential> findByIdAndUserId(Long id, Long userId);
    Optional<WebAuthnCredential> findByCredentialIdAndUserHandle(String credentialId, String userHandle);
    boolean existsByCredentialId(String credentialId);

    @Modifying
    @Query("DELETE FROM WebAuthnCredential w WHERE w.user.id = :userId")
    void deleteByUserId(@Param("userId") Long userId);
}
