package com.example.expensetracker.domain.report.service;


import com.example.expensetracker.domain.report.service.monthly.html.MonthlyHtmlReportGenerator;
import com.example.expensetracker.domain.report.service.monthly.MonthlyReportServiceImpl;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.mail.javamail.JavaMailSender;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Collections;
import java.util.List;
import java.util.Optional;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

import com.example.expensetracker.domain.budget.model.Budget;
import com.example.expensetracker.domain.budget.repository.BudgetRepository;
import com.example.expensetracker.domain.expense.model.Category;
import com.example.expensetracker.domain.expense.model.Expense;
import com.example.expensetracker.domain.expense.repository.ExpenseRepository;
import com.example.expensetracker.domain.goal.model.SavingsGoal;
import com.example.expensetracker.domain.goal.repository.SavingsGoalRepository;
import com.example.expensetracker.domain.income.model.Income;
import com.example.expensetracker.domain.income.repository.IncomeRepository;
import com.example.expensetracker.domain.report.dto.MonthlyReportDto;
import com.example.expensetracker.domain.report.model.MonthlyReportLog;
import com.example.expensetracker.domain.report.repository.MonthlyReportLogRepository;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.repository.UserRepository;
import com.example.expensetracker.infrastructure.exception.EmailDeliveryException;




@ExtendWith(MockitoExtension.class)
@DisplayName("MonthlyReportServiceImpl Unit Tests")
class MonthlyReportServiceImplTest {

    @Mock
    private UserRepository userRepository;

    @Mock
    private ExpenseRepository expenseRepository;

    @Mock
    private IncomeRepository incomeRepository;

    @Mock
    private SavingsGoalRepository savingsGoalRepository;

    @Mock
    private BudgetRepository budgetRepository;

    @Mock
    private MonthlyReportLogRepository reportLogRepository;

    @Mock
    private ObjectProvider<JavaMailSender> mailSenderProvider;

    @Mock
    private org.springframework.transaction.PlatformTransactionManager transactionManager;

    private MonthlyReportServiceImpl reportService;

    private User testUser;
    private Expense testExpense;
    private Income testIncome;
    private Budget testBudget;
    private SavingsGoal testGoal;

    @BeforeEach
    void setUp() {
        reportService = new MonthlyReportServiceImpl(
                userRepository,
                expenseRepository,
                incomeRepository,
                savingsGoalRepository,
                budgetRepository,
                reportLogRepository,
                mailSenderProvider,
                new MonthlyHtmlReportGenerator(),
                transactionManager
        );

        testUser = new User();
        testUser.setId(1L);
        testUser.setName("Alice Walker");
        testUser.setEmail("alice@example.com");
        testUser.setCurrency("USD");

        Category foodCategory = new Category();
        foodCategory.setId(10L);
        foodCategory.setName("Dining");

        testExpense = new Expense();
        testExpense.setId(101L);
        testExpense.setUser(testUser);
        testExpense.setAmount(new BigDecimal("200.00"));
        testExpense.setDescription("Dinner Party");
        testExpense.setExpenseDate(LocalDate.of(2026, 8, 15));
        testExpense.setCategory(foodCategory);
        testExpense.setRecurring(false);

        testIncome = new Income();
        testIncome.setId(201L);
        testIncome.setUser(testUser);
        testIncome.setAmount(new BigDecimal("1000.00"));
        testIncome.setSource("Salary");
        testIncome.setIncomeDate(LocalDate.of(2026, 8, 1));
        testIncome.setIsRecurring(true);

        testBudget = new Budget();
        testBudget.setId(301L);
        testBudget.setUser(testUser);
        testBudget.setCategory(foodCategory);
        testBudget.setLimitAmount(new BigDecimal("300.00"));

        testGoal = new SavingsGoal();
        testGoal.setId(401L);
        testGoal.setUser(testUser);
        testGoal.setName("Vacation");
        testGoal.setTargetAmount(new BigDecimal("2000.00"));
        testGoal.setCurrentAmount(new BigDecimal("500.00"));
        testGoal.setStatus("IN_PROGRESS");
    }

    @Test
    @DisplayName("generateMonthlyReport: calculates accurate aggregates, net flow, and savings rate")
    void generateMonthlyReport_success() {
        when(userRepository.findById(1L)).thenReturn(Optional.of(testUser));
        when(expenseRepository.findByUserAndExpenseDateBetween(
                eq(testUser), any(LocalDate.class), any(LocalDate.class)))
                .thenReturn(List.of(testExpense));
        when(incomeRepository.findByUserAndIncomeDateBetween(eq(testUser), any(LocalDate.class), any(LocalDate.class)))
                .thenReturn(List.of(testIncome));
        when(savingsGoalRepository.findByUser(testUser)).thenReturn(List.of(testGoal));
        when(budgetRepository.findByUser(testUser)).thenReturn(List.of(testBudget));

        MonthlyReportDto report = reportService.generateMonthlyReport(1L, 2026, 8);

        assertNotNull(report);
        assertEquals(2026, report.year());
        assertEquals(8, report.month());
        assertEquals(new BigDecimal("200.00"), report.totalOutflow());
        assertEquals(new BigDecimal("1000.00"), report.totalIncome());
        assertEquals(new BigDecimal("800.00"), report.netCashFlow());
        assertEquals(80.0, report.savingsRate());
        assertEquals(1, report.transactionCount());
        assertEquals(100, report.budgetHealthScore());
        assertFalse(report.insights().isEmpty());
    }

    @Test
    @DisplayName("generateMonthlyReport: throws IllegalArgumentException when userId is null")
    void generateMonthlyReport_nullUserId() {
        assertThrows(IllegalArgumentException.class, () -> reportService.generateMonthlyReport(null, 2026, 8));
    }

    @Test
    @DisplayName("generateMonthlyReport: throws IllegalArgumentException when month is invalid")
    void generateMonthlyReport_invalidMonth() {
        IllegalArgumentException ex = assertThrows(IllegalArgumentException.class,
                () -> reportService.generateMonthlyReport(1L, 2026, 13));
        assertTrue(ex.getMessage().contains("Month must be between 1 and 12"));
    }

    @Test
    @DisplayName("generateMonthlyReport: throws IllegalArgumentException when year is out of bounds")
    void generateMonthlyReport_invalidYear() {
        IllegalArgumentException ex = assertThrows(IllegalArgumentException.class,
                () -> reportService.generateMonthlyReport(1L, 1899, 5));
        assertTrue(ex.getMessage().contains("Year must be between 1900 and 2100"));
    }

    @Test
    @DisplayName("generateMonthlyReport: throws IllegalArgumentException when user does not exist")
    void generateMonthlyReport_userNotFound() {
        when(userRepository.findById(999L)).thenReturn(Optional.empty());

        IllegalArgumentException ex = assertThrows(IllegalArgumentException.class,
                () -> reportService.generateMonthlyReport(999L, 2026, 8));
        assertTrue(ex.getMessage().contains("User not found"));
    }

    @Test
    @DisplayName("generateMonthlyReportHtml: renders responsive standalone HTML report")
    void generateMonthlyReportHtml_success() {
        when(userRepository.findById(1L)).thenReturn(Optional.of(testUser));
        when(expenseRepository.findByUserAndExpenseDateBetween(
                eq(testUser), any(LocalDate.class), any(LocalDate.class)))
                .thenReturn(List.of(testExpense));
        when(incomeRepository.findByUserAndIncomeDateBetween(eq(testUser), any(LocalDate.class), any(LocalDate.class)))
                .thenReturn(List.of(testIncome));
        when(savingsGoalRepository.findByUser(testUser)).thenReturn(Collections.emptyList());
        when(budgetRepository.findByUser(testUser)).thenReturn(Collections.emptyList());

        String html = reportService.generateMonthlyReportHtml(1L, 2026, 8);

        assertNotNull(html);
        assertTrue(html.contains("<!DOCTYPE html>"));
        assertTrue(html.contains("Alice Walker"));
        assertTrue(html.contains("OBSIDIAN &amp; LUXURY GOLD EXECUTIVE STATEMENT"), "branded report title");
        assertTrue(html.contains("August 2026"));
    }

    @Test
    @DisplayName("generateMonthlyReportHtml: throws IllegalArgumentException when userId is null")
    void generateMonthlyReportHtml_nullUserId() {
        assertThrows(IllegalArgumentException.class, () -> reportService.generateMonthlyReportHtml(null, 2026, 8));
    }

    @Test
    @DisplayName("sendMonthlyReportEmail: throws EmailDeliveryException on disabled mail")
    void sendMonthlyReportEmail_disabledMailThrowsAndLogs() {
        when(userRepository.findById(1L)).thenReturn(Optional.of(testUser));
        when(reportLogRepository.findByUserAndReportYearAndReportMonth(testUser, 2026, 8))
                .thenReturn(Optional.empty());

        EmailDeliveryException ex = assertThrows(EmailDeliveryException.class,
                () -> reportService.sendMonthlyReportEmail(1L, 2026, 8));
        assertTrue(ex.getMessage().contains("Email delivery is disabled or unconfigured"));

        verify(reportLogRepository).save(any(MonthlyReportLog.class));
    }

    @Test
    @DisplayName("sendMonthlyReportEmail: throws IllegalArgumentException on invalid params")
    void sendMonthlyReportEmail_invalidParams() {
        assertThrows(IllegalArgumentException.class, () -> reportService.sendMonthlyReportEmail(null, 2026, 8));
        assertThrows(IllegalArgumentException.class, () -> reportService.sendMonthlyReportEmail(1L, 2026, 0));
        assertThrows(IllegalArgumentException.class, () -> reportService.sendMonthlyReportEmail(1L, 1800, 8));
    }

    private Income incomeOf(String amount, String source, LocalDate date) {
        Income income = new Income();
        income.setUser(testUser);
        income.setAmount(new BigDecimal(amount));
        income.setSource(source);
        income.setIncomeDate(date);
        income.setIsRecurring(false);
        return income;
    }

    private void stubReportData(List<Income> incomes) {
        when(userRepository.findById(1L)).thenReturn(Optional.of(testUser));
        when(expenseRepository.findByUserAndExpenseDateBetween(
                eq(testUser), any(LocalDate.class), any(LocalDate.class)))
                .thenReturn(List.of(testExpense));
        when(incomeRepository.findByUserAndIncomeDateBetween(eq(testUser), any(LocalDate.class), any(LocalDate.class)))
                .thenReturn(incomes);
        when(savingsGoalRepository.findByUser(testUser)).thenReturn(List.of(testGoal));
        when(budgetRepository.findByUser(testUser)).thenReturn(List.of(testBudget));
    }

    @Test
    @DisplayName("generateMonthlyReport: salary credited early counts toward the month it is for, not the day it landed")
    void generateMonthlyReport_earlySalaryCountsTowardItsMonth() {
        Income augustSalary = incomeOf("5000.00", "Salary", LocalDate.of(2026, 7, 30));
        augustSalary.setCountsTowardMonth("2026-08");
        Income septemberSalary = incomeOf("7000.00", "Salary", LocalDate.of(2026, 8, 30));
        septemberSalary.setCountsTowardMonth("2026-09");
        stubReportData(List.of(testIncome, augustSalary, septemberSalary));

        MonthlyReportDto report = reportService.generateMonthlyReport(1L, 2026, 8);

        // 1000 credited in August + 5000 credited on Jul 30 for August; the Aug 30 payment is September's.
        assertEquals(new BigDecimal("6000.00"), report.totalIncome());
        assertEquals(2, report.incomes().size());
    }

    @Test
    @DisplayName("generateMonthlyReport: money handed back reduces spending and is not counted as income")
    void generateMonthlyReport_reimbursementReducesSpendingNotIncome() {
        Income refund = incomeOf("50.00", "Dinner split", LocalDate.of(2026, 8, 10));
        refund.setKind("REIMBURSEMENT");
        stubReportData(List.of(testIncome, refund));

        MonthlyReportDto report = reportService.generateMonthlyReport(1L, 2026, 8);

        assertEquals(new BigDecimal("1000.00"), report.totalIncome());
        assertEquals(new BigDecimal("50.00"), report.totalReimbursed());
        assertEquals(new BigDecimal("150.00"), report.totalOutflow());
        assertEquals(new BigDecimal("850.00"), report.netCashFlow());
        assertEquals(85.0, report.savingsRate());
    }

    @Test
    @DisplayName("generateMonthlyReport: a reimbursement larger than the month's spending never makes spending negative")
    void generateMonthlyReport_reimbursementClampsAtZero() {
        Income refund = incomeOf("500.00", "Insurance claim", LocalDate.of(2026, 8, 10));
        refund.setKind("REIMBURSEMENT");
        stubReportData(List.of(testIncome, refund));

        MonthlyReportDto report = reportService.generateMonthlyReport(1L, 2026, 8);

        assertEquals(0, report.totalOutflow().signum());
        assertEquals(new BigDecimal("500.00"), report.totalReimbursed());
    }

    @Nested
    @DisplayName("sendAutomatedMonthlyReports")
    class AutomatedReports {

        private User user(long id) {
            User u = new User();
            u.setId(id);
            u.setEmail("user" + id + "@example.com");
            return u;
        }

        private void enableMail() {
            org.springframework.test.util.ReflectionTestUtils.setField(reportService, "mailEnabled", true);
            org.springframework.test.util.ReflectionTestUtils.setField(reportService, "configuredMailHost", "smtp.test");
            when(mailSenderProvider.getIfAvailable()).thenReturn(mock(JavaMailSender.class));
        }

        @Test
        @DisplayName("does nothing when mail is not configured")
        void skippedWhenMailDisabled() {
            reportService.sendAutomatedMonthlyReports();

            verifyNoInteractions(userRepository);
        }

        @Test
        @DisplayName("emails only users whose report was not already sent, across all pages")
        void sendsOnlyPendingReports() {
            enableMail();
            User sent = user(1);
            User pending = user(2);
            when(userRepository.findAll(any(org.springframework.data.domain.Pageable.class))).thenReturn(
                    new org.springframework.data.domain.PageImpl<>(List.of(sent),
                            org.springframework.data.domain.PageRequest.of(0, 200), 201),
                    new org.springframework.data.domain.PageImpl<>(List.of(pending),
                            org.springframework.data.domain.PageRequest.of(1, 200), 201));
            when(reportLogRepository.existsByUserAndReportYearAndReportMonthAndSentSuccessfullyTrue(
                    eq(sent), anyInt(), anyInt())).thenReturn(true);
            when(reportLogRepository.existsByUserAndReportYearAndReportMonthAndSentSuccessfullyTrue(
                    eq(pending), anyInt(), anyInt())).thenReturn(false);

            MonthlyReportServiceImpl spy = spy(reportService);
            doNothing().when(spy).sendMonthlyReportEmail(anyLong(), anyInt(), anyInt());

            spy.sendAutomatedMonthlyReports();

            verify(spy, never()).sendMonthlyReportEmail(eq(1L), anyInt(), anyInt());
            verify(spy).sendMonthlyReportEmail(eq(2L), anyInt(), anyInt());
        }

        @Test
        @DisplayName("one user's delivery failure does not stop the others")
        void failureDoesNotStopTheRun() {
            enableMail();
            User first = user(1);
            User second = user(2);
            when(userRepository.findAll(any(org.springframework.data.domain.Pageable.class)))
                    .thenReturn(new org.springframework.data.domain.PageImpl<>(List.of(first, second)));
            when(reportLogRepository.existsByUserAndReportYearAndReportMonthAndSentSuccessfullyTrue(
                    any(User.class), anyInt(), anyInt())).thenReturn(false);

            MonthlyReportServiceImpl spy = spy(reportService);
            doThrow(new EmailDeliveryException("smtp down")).when(spy).sendMonthlyReportEmail(eq(1L), anyInt(), anyInt());
            doNothing().when(spy).sendMonthlyReportEmail(eq(2L), anyInt(), anyInt());

            spy.sendAutomatedMonthlyReports();

            verify(spy).sendMonthlyReportEmail(eq(1L), anyInt(), anyInt());
            verify(spy).sendMonthlyReportEmail(eq(2L), anyInt(), anyInt());
        }
    }
}
