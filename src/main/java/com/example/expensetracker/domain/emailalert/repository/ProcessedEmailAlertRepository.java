package com.example.expensetracker.domain.emailalert.repository;

import com.example.expensetracker.domain.emailalert.model.ProcessedEmailAlert;
import org.springframework.data.jpa.repository.JpaRepository;

/** Data-access repository for {@link ProcessedEmailAlert}. */
public interface ProcessedEmailAlertRepository extends JpaRepository<ProcessedEmailAlert, Long> {

    boolean existsByUserIdAndMessageIdHash(Long userId, String messageIdHash);

    boolean existsByUserIdAndReferenceId(Long userId, String referenceId);

    boolean existsByUserIdAndFingerprint(Long userId, String fingerprint);
}
