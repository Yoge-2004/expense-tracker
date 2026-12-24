package com.example.expensetracker.domain.goal.repository;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

import com.example.expensetracker.domain.goal.model.SavingsGoal;
import com.example.expensetracker.domain.user.model.User;

/**
 * Spring Data JPA repository for {@link SavingsGoal} entities.
 *
 * @author Yogeshwaran
 */
public interface SavingsGoalRepository extends JpaRepository<SavingsGoal, Long> {

    /**
     * Retrieves all savings goals configured for a specific user.
     *
     * @param user the user entity
     * @return list of savings goals
     */
    List<SavingsGoal> findByUser(User user);

    /**
     * Finds a savings goal by ID enforcing user tenancy / ownership.
     *
     * @param id the savings goal ID
     * @param user the user entity
     * @return optional containing the matching savings goal if found and owned by user
     */
    Optional<SavingsGoal> findByIdAndUser(Long id, User user);

    /**
     * Retrieves all recurring savings goals whose next due date is on or before the given threshold date.
     *
     * @param date threshold date
     * @return list of due recurring savings goals
     */
    @Query("SELECT s FROM SavingsGoal s JOIN FETCH s.user WHERE s.isRecurring = true AND s.nextDueDate <= :date")
    List<SavingsGoal> findByIsRecurringTrueAndNextDueDateLessThanEqual(@Param("date") LocalDate date);

    /**
     * Retrieves all recurring savings goals configured for a specific user.
     *
     * @param user the user entity
     * @return list of recurring savings goals
     */
    List<SavingsGoal> findByUserAndIsRecurringTrue(User user);

    /**
     * Deletes all savings goals owned by the specified user.
     *
     * @param userId the ID of the owning user
     */
    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("DELETE FROM SavingsGoal s WHERE s.user.id = :userId")
    void deleteByUserId(@Param("userId") Long userId);

    /**
     * Atomically adds {@code amount} to the {@code currentAmount} of the savings goal
     * identified by {@code goalId} and {@code user}, returning the number of rows affected.
     * <p>
     * Used by {@link com.example.expensetracker.domain.goal.service.SavingsGoalServiceImpl#depositToGoal}
     * to prevent the lost-update race that occurred when concurrent deposits both read the
     * same {@code currentAmount}, both compute the same new total, and the last writer wins
     * (silently losing one deposit).
     * </p>
     *
     * @param goalId the savings goal ID
     * @param user   the owning user
     * @param amount the amount to add (must be &gt; 0)
     * @return 1 if the row was updated, 0 otherwise (wrong goal ID or not owned by this user)
     */
    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("""
            UPDATE SavingsGoal s SET s.currentAmount = COALESCE(s.currentAmount, 0) + :amount \
            WHERE s.id = :goalId AND s.user = :user""")
    int addToCurrentAmount(@Param("goalId") Long goalId, @Param("user") User user, @Param("amount") BigDecimal amount);
}
