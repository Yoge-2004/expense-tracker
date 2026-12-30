package com.example.expensetracker.domain.expense.repository;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Collection;
import java.util.List;
import java.util.Optional;

import com.example.expensetracker.domain.expense.dto.CategorySpendSummary;
import com.example.expensetracker.domain.expense.model.Expense;
import com.example.expensetracker.domain.user.model.User;



/**
 * Spring Data JPA repository for {@link Expense} entities.
 *
 * @author Yogeshwaran
 * @version 1.0
 * @see Expense
 */
public interface ExpenseRepository extends JpaRepository<Expense, Long> {

    @Query("""
            SELECT e FROM Expense e LEFT JOIN FETCH e.category WHERE e.user = :user \
            ORDER BY e.expenseDate DESC, e.id DESC""")
    List<Expense> findByUser(@Param("user") User user);

    @Query("SELECT e FROM Expense e LEFT JOIN FETCH e.category WHERE e.id = :id AND e.user = :user")
    Optional<Expense> findByIdAndUser(@Param("id") Long id, @Param("user") User user);

    @Query("SELECT e FROM Expense e LEFT JOIN FETCH e.category WHERE e.user = :user AND e.expenseDate BETWEEN :startDate AND :endDate ORDER BY e.expenseDate DESC, e.id DESC")
    List<Expense> findByUserAndExpenseDateBetween(@Param("user") User user, @Param("startDate") LocalDate startDate, @Param("endDate") LocalDate endDate);

    @Query("SELECT e FROM Expense e LEFT JOIN FETCH e.category WHERE e.user = :user AND e.expenseDate >= :startDate ORDER BY e.expenseDate DESC, e.id DESC")
    List<Expense> findByUserAndExpenseDateGreaterThanEqual(@Param("user") User user, @Param("startDate") LocalDate startDate);

    @Query("SELECT e FROM Expense e LEFT JOIN FETCH e.category WHERE e.user = :user AND e.expenseDate <= :endDate ORDER BY e.expenseDate DESC, e.id DESC")
    List<Expense> findByUserAndExpenseDateLessThanEqual(@Param("user") User user, @Param("endDate") LocalDate endDate);

    boolean existsByCategory_Id(Long categoryId);

    Optional<Expense> findFirstByUserIdAndDescriptionContainingIgnoreCase(Long userId, String referenceId);

    @Query("""
            SELECT e FROM Expense e
            WHERE e.user.id = :userId
              AND e.amount = :amount
              AND e.expenseDate BETWEEN :startDate AND :endDate
              AND e.createdAt BETWEEN :createdAfter AND :createdBefore
            ORDER BY e.createdAt DESC""")
    List<Expense> findRecentCrossChannelMatch(
            @Param("userId") Long userId,
            @Param("amount") BigDecimal amount,
            @Param("startDate") LocalDate startDate,
            @Param("endDate") LocalDate endDate,
            @Param("createdAfter") LocalDateTime createdAfter,
            @Param("createdBefore") LocalDateTime createdBefore,
            Pageable pageable);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("DELETE FROM Expense e WHERE e.user.id = :userId")
    void deleteByUserId(@Param("userId") Long userId);

    @Query("SELECT COALESCE(SUM(e.amount), 0) FROM Expense e")
    BigDecimal sumTotalExpensesAmount();

    long countByUser(User user);

    /**
     * Expense counts for a whole page of users in ONE query: rows of {userId, count}. Users with no expenses
     * are absent from the result. The admin users list used to call countByUser once per row (15 extra round
     * trips to a remote database for every page, for every admin that opened the tab).
     */
    @Query("SELECT e.user.id, COUNT(e) FROM Expense e WHERE e.user.id IN :userIds GROUP BY e.user.id")
    List<Object[]> countByUserIds(@Param("userIds") Collection<Long> userIds);

    @Query("SELECT COALESCE(SUM(e.amount), 0) FROM Expense e WHERE e.user = :user")
    BigDecimal sumTotalExpensesAmountByUser(@Param("user") User user);

    @Query(value = "SELECT e FROM Expense e LEFT JOIN FETCH e.category ORDER BY e.expenseDate DESC, e.id DESC",
           countQuery = "SELECT COUNT(e) FROM Expense e")
    Page<Expense> findAllWithCategory(Pageable pageable);

    @Query(value = "SELECT e FROM Expense e LEFT JOIN FETCH e.category WHERE e.user = :user ORDER BY e.expenseDate DESC, e.id DESC",
           countQuery = "SELECT COUNT(e) FROM Expense e WHERE e.user = :user")
    Page<Expense> findByUserWithCategory(@Param("user") User user, Pageable pageable);

    @Query("""
            SELECT new com.example.expensetracker.domain.expense.dto.CategorySpendSummary(e.category.id, SUM(e.amount))
            FROM Expense e
            WHERE e.user = :user
              AND e.category IS NOT NULL
              AND e.expenseDate BETWEEN :startDate AND :endDate
            GROUP BY e.category.id""")
    List<CategorySpendSummary> sumAmountByCategoryForUserBetween(
            @Param("user") User user,
            @Param("startDate") LocalDate startDate,
            @Param("endDate") LocalDate endDate);
}
