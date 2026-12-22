package com.example.expensetracker.domain.user.repository;

import com.example.expensetracker.domain.user.model.PasswordResetOtp;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

/**
 * Spring Data JPA repository for {@link PasswordResetOtp} entities.
 */
public interface PasswordResetOtpRepository extends JpaRepository<PasswordResetOtp, Long> {

    /**
     * Retrieves the most recently issued, still-unused OTP for an email address
     * and a specific purpose (e.g. {@code "PASSWORD_RESET"} or {@code "SIGNUP"}).
     *
     * @param email   the account email the OTP was issued for
     * @param purpose the OTP purpose to filter by
     * @return the newest unused {@link PasswordResetOtp} row for this email + purpose, if any
     */
    Optional<PasswordResetOtp> findFirstByEmailAndPurposeAndUsedFalseOrderByCreatedAtDesc(String email, String purpose);

    /**
     * Marks all currently unused OTP records for the given email and purpose as used.
     * Prevents concurrent requests from leaving older OTP rows active.
     *
     * @param email   user email address (matched case-insensitively)
     * @param purpose OTP purpose (e.g. {@code "PASSWORD_RESET"} or {@code "SIGNUP"})
     * @return number of rows updated
     */
    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("UPDATE PasswordResetOtp o SET o.used = true "
            + "WHERE LOWER(o.email) = LOWER(:email) AND o.purpose = :purpose AND o.used = false")
    int markAllUnusedAsUsed(@Param("email") String email, @Param("purpose") String purpose);

    /**
     * Deletes all OTP records matching the given email address case-insensitively.
     *
     * @param email user email address
     */
    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("DELETE FROM PasswordResetOtp o WHERE LOWER(o.email) = LOWER(:email)")
    void deleteByEmailIgnoreCase(@Param("email") String email);
}
