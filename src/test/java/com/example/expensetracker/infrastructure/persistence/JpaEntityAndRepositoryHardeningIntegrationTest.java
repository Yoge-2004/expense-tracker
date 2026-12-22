package com.example.expensetracker.infrastructure.persistence;

import com.example.expensetracker.domain.goal.model.SavingsGoal;
import com.example.expensetracker.domain.goal.repository.SavingsGoalRepository;
import com.example.expensetracker.domain.income.model.Income;
import com.example.expensetracker.domain.income.repository.IncomeRepository;
import com.example.expensetracker.domain.notification.model.AppNotification;
import com.example.expensetracker.domain.notification.model.NotificationPreference;
import com.example.expensetracker.domain.notification.model.NotificationType;
import com.example.expensetracker.domain.notification.repository.AppNotificationRepository;
import com.example.expensetracker.domain.user.model.Role;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.model.WebAuthnChallenge;
import com.example.expensetracker.domain.user.repository.UserRepository;
import com.example.expensetracker.domain.user.repository.WebAuthnChallengeRepository;
import org.hibernate.Hibernate;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.Arrays;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest
@ActiveProfiles("test")
@DisplayName("Batch 6D JPA Entity & Repository Hardening Integration Tests")
class JpaEntityAndRepositoryHardeningIntegrationTest {

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private IncomeRepository incomeRepository;

    @Autowired
    private SavingsGoalRepository savingsGoalRepository;

    @Autowired
    private AppNotificationRepository appNotificationRepository;

    @Autowired
    private WebAuthnChallengeRepository webAuthnChallengeRepository;

    private User persistUser(String suffix) {
        User u = User.builder()
                .name("Hardening User " + suffix)
                .username("hardening_" + suffix + "_" + UUID.randomUUID().toString().substring(0, 6))
                .email("hardening_" + suffix + "_" + UUID.randomUUID().toString().substring(0, 6) + "@example.com")
                .password("$2a$10$dummyhashdummyhashdummyhashdummyhashdummyhashdummyha")
                .enabled(true)
                .accountLocked(false)
                .role(Role.ROLE_USER)
                .build();
        return userRepository.save(u);
    }

    @Test
    @DisplayName("Recurring income and savings queries eagerly fetch owning user via JOIN FETCH")
    void recurringSchedulerQueriesEagerlyFetchUser() {
        User user = persistUser("sched");
        LocalDate today = LocalDate.of(2026, 12, 20);

        Income dueIncome = Income.builder()
                .amount(new BigDecimal("5000.00"))
                .source("Salary")
                .incomeDate(today.minusMonths(1))
                .isRecurring(true)
                .frequency("MONTHLY")
                .nextDueDate(today)
                .user(user)
                .build();
        incomeRepository.save(dueIncome);

        SavingsGoal dueGoal = SavingsGoal.builder()
                .name("Emergency SIP")
                .targetAmount(new BigDecimal("100000.00"))
                .currentAmount(BigDecimal.ZERO)
                .isRecurring(true)
                .recurringAmount(new BigDecimal("2500.00"))
                .frequency("MONTHLY")
                .nextDueDate(today)
                .user(user)
                .build();
        savingsGoalRepository.save(dueGoal);

        List<Income> dueIncomes = incomeRepository.findByIsRecurringTrueAndNextDueDateLessThanEqual(today);
        assertThat(dueIncomes).anySatisfy(i -> {
            assertThat(i.getId()).isEqualTo(dueIncome.getId());
            assertThat(Hibernate.isInitialized(i.getUser())).isTrue();
            assertThat(i.getUser().getEmail()).isEqualTo(user.getEmail());
        });

        List<SavingsGoal> dueGoals = savingsGoalRepository.findByIsRecurringTrueAndNextDueDateLessThanEqual(today);
        assertThat(dueGoals).anySatisfy(g -> {
            assertThat(g.getId()).isEqualTo(dueGoal.getId());
            assertThat(Hibernate.isInitialized(g.getUser())).isTrue();
            assertThat(g.getUser().getEmail()).isEqualTo(user.getEmail());
        });
    }

    @Test
    @DisplayName("Bulk JPQL deleteByCreatedAtBefore deletes expired notifications and returns count")
    void bulkDeleteExpiredNotifications() {
        User user = persistUser("notif");
        LocalDateTime now = LocalDateTime.now(ZoneOffset.UTC);

        AppNotification oldNotif = new AppNotification();
        oldNotif.setUser(user);
        oldNotif.setType(NotificationType.BUDGET_EXCEEDED.name());
        oldNotif.setTitle("Old alert");
        oldNotif.setBody("Expired body");
        oldNotif.setDedupeKey("old:" + UUID.randomUUID());
        oldNotif.setCreatedAt(now.minusDays(90));
        appNotificationRepository.save(oldNotif);

        AppNotification freshNotif = new AppNotification();
        freshNotif.setUser(user);
        freshNotif.setType(NotificationType.BUDGET_EXCEEDED.name());
        freshNotif.setTitle("Fresh alert");
        freshNotif.setBody("Current body");
        freshNotif.setDedupeKey("fresh:" + UUID.randomUUID());
        appNotificationRepository.save(freshNotif);

        long deleted = appNotificationRepository.deleteByCreatedAtBefore(now.minusDays(30));
        assertThat(deleted).isGreaterThanOrEqualTo(1L);
        assertThat(appNotificationRepository.findById(oldNotif.getId())).isEmpty();
        assertThat(appNotificationRepository.findById(freshNotif.getId())).isPresent();
    }

    @Test
    @Transactional
    @DisplayName("Bulk JPQL deleteByExpiresAtBefore purges expired WebAuthn challenges")
    void bulkDeleteExpiredWebAuthnChallenges() {
        LocalDateTime now = LocalDateTime.now(ZoneOffset.UTC);
        String expiredId = "exp-" + UUID.randomUUID();
        String activeId = "act-" + UUID.randomUUID();

        webAuthnChallengeRepository.save(WebAuthnChallenge.builder()
                .id(expiredId)
                .userId(1L)
                .ceremony("LOGIN")
                .requestJson("{}")
                .expiresAt(now.minusMinutes(10))
                .build());
        webAuthnChallengeRepository.save(WebAuthnChallenge.builder()
                .id(activeId)
                .userId(1L)
                .ceremony("LOGIN")
                .requestJson("{}")
                .expiresAt(now.plusMinutes(10))
                .build());

        webAuthnChallengeRepository.deleteByExpiresAtBefore(now);

        assertThat(webAuthnChallengeRepository.findById(expiredId)).isEmpty();
        assertThat(webAuthnChallengeRepository.findById(activeId)).isPresent();
    }

    @Test
    @DisplayName("NotificationPreference.setDisabled handles null, duplicates, and null elements safely")
    void notificationPreferenceNullSafety() {
        NotificationPreference pref = new NotificationPreference();
        pref.setDisabled(null);
        assertThat(pref.getDisabledTypes()).isEmpty();
        assertThat(pref.disabledSet()).isEmpty();

        pref.setDisabled(Arrays.asList(NotificationType.BUDGET_EXCEEDED, null, NotificationType.BUDGET_EXCEEDED));
        assertThat(pref.getDisabledTypes()).isEqualTo(NotificationType.BUDGET_EXCEEDED.name());
        assertThat(pref.disabledSet()).containsExactly(NotificationType.BUDGET_EXCEEDED);
    }
}
