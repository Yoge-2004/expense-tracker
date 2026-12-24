package com.example.expensetracker.domain.report.service.reconciliation;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.example.expensetracker.domain.expense.model.Expense;
import com.example.expensetracker.domain.expense.repository.CategoryRepository;
import com.example.expensetracker.domain.expense.service.core.ExpenseService;
import com.example.expensetracker.domain.income.dto.IncomeDto;
import com.example.expensetracker.domain.income.service.IncomeService;
import com.example.expensetracker.domain.user.model.User;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;

@DisplayName("BankStatementReconciliationServiceImpl")
class BankStatementReconciliationServiceImplTest {

    private ExpenseService expenseService;
    private IncomeService incomeService;
    private CategoryRepository categoryRepository;
    private BankStatementReconciliationServiceImpl service;
    private User user;

    @BeforeEach
    void setUp() {
        expenseService = mock(ExpenseService.class);
        incomeService = mock(IncomeService.class);
        categoryRepository = mock(CategoryRepository.class);
        when(categoryRepository.save(any())).thenAnswer(inv -> inv.getArgument(0));
        service = new BankStatementReconciliationServiceImpl(expenseService, incomeService, categoryRepository);
        user = new User();
        user.setId(1L);
        user.setEmail("user@example.com");
    }

    @Test
    @DisplayName("prefers exact date match over +/-2 day match and captures missed debits & credits")
    void prefersClosestDateMatchAndCapturesMissedEntries() {
        Expense twoDaysAgo = new Expense();
        twoDaysAgo.setAmount(new BigDecimal("50.00"));
        twoDaysAgo.setExpenseDate(LocalDate.of(2026, 12, 18));

        Expense exactDay = new Expense();
        exactDay.setAmount(new BigDecimal("50.00"));
        exactDay.setExpenseDate(LocalDate.of(2026, 12, 20));

        when(expenseService.getUserExpenses(user)).thenReturn(List.of(twoDaysAgo, exactDay));
        when(incomeService.getUserIncomes(user)).thenReturn(List.of(
                new IncomeDto(1L, new BigDecimal("1000.00"), "Salary", "Dec Salary", LocalDate.of(2026, 12, 20), false, null)));

        String csv = """
                Date,Narration,Debit,Credit,RefNo
                2026-12-20,UPI/STARBUCKS/123,50.00,,REF1
                2026-12-20,POS 1234 GROCERY MART,"€12,50",,REF2
                2026-12-20,NEFT-SALARY,,1000.00,REF3
                2026-12-20,INVALID ROW,,
                """;
        MockMultipartFile file = new MockMultipartFile("file", "stmt.csv", "text/csv", csv.getBytes(StandardCharsets.UTF_8));

        Map<String, Object> result = service.reconcileBankStatement(file, user);

        assertEquals(3, result.get("totalRows"));
        assertEquals(1, result.get("skippedRows"));
        assertEquals(2, result.get("reconciledCount"));
        assertEquals(1, result.get("newExpensesCount"));
        assertEquals(0, result.get("newIncomesCount"));
        @SuppressWarnings("unchecked")
        List<String> logs = (List<String>) result.get("logs");
        assertTrue(logs.get(0).contains("2026-12-20"));
        verify(expenseService).createExpenses(any(), eq(user));
    }

    @Test
    @DisplayName("handles negative single-column CSV amounts as debits instead of dropping them")
    void handlesSignedSingleColumnAmountCsv() {
        when(expenseService.getUserExpenses(user)).thenReturn(List.of());
        when(incomeService.getUserIncomes(user)).thenReturn(List.of());

        String csv = """
                Date,Description,Amount
                2026-12-20,Coffee Shop,-15.75
                """;
        MockMultipartFile file = new MockMultipartFile("file", "signed.csv", "text/csv", csv.getBytes(StandardCharsets.UTF_8));

        Map<String, Object> result = service.reconcileBankStatement(file, user);
        assertEquals(1, result.get("newExpensesCount"));
        assertEquals(0, result.get("reconciledCount"));
    }

    @Test
    @DisplayName("rejects null user or empty upload")
    void rejectsInvalidUploadArgs() {
        MockMultipartFile empty = new MockMultipartFile("file", "empty.csv", "text/csv", new byte[0]);
        assertThrows(IllegalArgumentException.class, () -> service.reconcileBankStatement(empty, null));
        assertThrows(IllegalArgumentException.class, () -> service.reconcileBankStatement(empty, user));
    }
}
