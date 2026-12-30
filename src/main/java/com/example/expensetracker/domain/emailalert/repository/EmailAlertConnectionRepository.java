package com.example.expensetracker.domain.emailalert.repository;

import com.example.expensetracker.domain.emailalert.model.EmailAlertConnection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

/** Data-access repository for {@link EmailAlertConnection}. */
public interface EmailAlertConnectionRepository extends JpaRepository<EmailAlertConnection, Long> {

    Optional<EmailAlertConnection> findByUserId(Long userId);

    List<EmailAlertConnection> findByEnabledTrue();

    void deleteByUserId(Long userId);
}
