package com.example.expensetracker.domain.notification.repository;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;
import java.time.LocalDateTime;
import java.util.Collection;
import java.util.List;

import com.example.expensetracker.domain.notification.model.AppNotification;
import com.example.expensetracker.domain.user.model.User;



/**
 * Spring Data JPA repository for {@link AppNotification} inbox records.
 */
@Repository
public interface AppNotificationRepository extends JpaRepository<AppNotification, Long> {

    List<AppNotification> findByUserOrderByCreatedAtDesc(User user, Pageable pageable);

    long countByUserAndReadAtIsNull(User user);

    boolean existsByUserAndDedupeKey(User user, String dedupeKey);

    List<AppNotification> findByUserAndReadAtIsNull(User user);

    List<AppNotification> findByUserAndIdIn(User user, Collection<Long> ids);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Transactional
    @Query("DELETE FROM AppNotification n WHERE n.createdAt < :cutoff")
    long deleteByCreatedAtBefore(@Param("cutoff") LocalDateTime cutoff);

    @Transactional
    long deleteByUserAndId(User user, Long id);

    @Transactional
    long deleteByUser(User user);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Transactional
    @Query("DELETE FROM AppNotification n WHERE n.user.id = :userId")
    void deleteByUserId(@Param("userId") Long userId);
}
