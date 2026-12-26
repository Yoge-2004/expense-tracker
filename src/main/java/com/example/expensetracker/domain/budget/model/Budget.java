package com.example.expensetracker.domain.budget.model;

import jakarta.persistence.*;
import lombok.*;
import java.math.BigDecimal;
import java.time.LocalDate;

import com.example.expensetracker.domain.expense.model.Category;
import com.example.expensetracker.domain.user.model.User;

/**
 * JPA entity representing a monthly spending budget for a specific expense category.
 *
 * <p>A {@code Budget} defines the maximum amount a {@link User} is allowed to spend
 * in a given {@link Category} within a calendar month. Budget status (spent vs. limit)
 * is calculated dynamically by the expense controller and returned via
 * {@link com.example.expensetracker.domain.budget.dto.BudgetStatusDto}.</p>
 *
 * <p>Each budget is uniquely scoped to a user–category pair. Attempting to create
 * a second budget for the same combination will update the existing one rather
 * than creating a duplicate.</p>
 *
 * @author Yogeshwaran
 * @version 1.0
 * @see com.example.expensetracker.domain.budget.repository.BudgetRepository
 */
@Entity
@Table(name = "budget", indexes = {
    @Index(name = "idx_budget_user_cat", columnList = "user_id, category_id")
})
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Budget {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "limit_amount", nullable = false, precision = 12, scale = 2)
    private BigDecimal limitAmount;

    @Builder.Default
    @Column(length = 20)
    private String period = "MONTHLY"; // MONTHLY, WEEKLY, YEARLY, CUSTOM

    @Column(name = "interval_days")
    private Integer intervalDays;

    @Column(name = "start_date")
    private LocalDate startDate;

    @Column(name = "end_date")
    private LocalDate endDate;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "category_id")
    private Category category;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false)
    private User user;

    public Budget(Long id, BigDecimal limitAmount, Category category, User user) {
        this.id = id;
        this.limitAmount = limitAmount;
        this.category = category;
        this.user = user;
    }

    /** Returns the period. */
    public String getPeriod() {
        return period != null ? period : "MONTHLY";
    }
}
