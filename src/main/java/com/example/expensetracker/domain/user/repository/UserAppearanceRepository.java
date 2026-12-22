package com.example.expensetracker.domain.user.repository;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;
import java.util.Optional;

import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.model.UserAppearance;



/**
 * Spring Data JPA repository for persisted {@link UserAppearance} UI preferences.
 */
@Repository
public interface UserAppearanceRepository extends JpaRepository<UserAppearance, Long> {
    Optional<UserAppearance> findByUserId(Long userId);
    Optional<UserAppearance> findByUser(User user);
    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("DELETE FROM UserAppearance ua WHERE ua.user.id = :userId")
    void deleteByUserId(@Param("userId") Long userId);
    void deleteByUser(User user);
}
