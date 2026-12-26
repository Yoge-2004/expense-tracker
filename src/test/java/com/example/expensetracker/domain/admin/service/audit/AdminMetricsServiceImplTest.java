package com.example.expensetracker.domain.admin.service.audit;

import java.math.BigDecimal;
import java.sql.SQLException;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import javax.sql.DataSource;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import com.example.expensetracker.domain.admin.dto.ops.AdminSummaryMetricsDto;
import com.example.expensetracker.domain.admin.dto.ops.AdminVolumeTrendDto;
import com.example.expensetracker.domain.admin.repository.PlatformDailyMetricsRepository;
import com.example.expensetracker.domain.expense.repository.ExpenseRepository;
import com.example.expensetracker.domain.income.repository.IncomeRepository;
import com.example.expensetracker.domain.user.repository.UserRepository;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
@DisplayName("AdminMetricsServiceImpl Unit Tests")
class AdminMetricsServiceImplTest {

    private static final Clock FIXED_CLOCK =
            Clock.fixed(Instant.parse("2026-06-15T10:00:00Z"), ZoneOffset.UTC);

    @Mock private UserRepository userRepository;
    @Mock private ExpenseRepository expenseRepository;
    @Mock private IncomeRepository incomeRepository;
    @Mock private PlatformDailyMetricsRepository dailyMetricsRepository;
    @Mock private DataSource dataSource;

    @Test
    @DisplayName("Sanitizes DB probe failure in dbStatus without leaking JDBC secrets and uses injected Clock")
    void sanitizesDbErrorAndUsesInjectedClock() throws Exception {
        AdminMetricsServiceImpl service = new AdminMetricsServiceImpl(
                userRepository, expenseRepository, incomeRepository,
                dailyMetricsRepository, dataSource, null, null, FIXED_CLOCK);

        when(userRepository.count()).thenReturn(10L);
        when(userRepository.countByAccountLocked(true)).thenReturn(2L);
        when(expenseRepository.count()).thenReturn(40L);
        when(expenseRepository.sumTotalExpensesAmount()).thenReturn(new BigDecimal("1234.50"));
        when(incomeRepository.sumTotalIncomesAmount()).thenReturn(new BigDecimal("5000.00"));
        when(dataSource.getConnection()).thenThrow(new SQLException("FATAL: password=supersecret for jdbc:postgresql://db"));
        when(dailyMetricsRepository.findById(LocalDate.of(2026, 6, 15))).thenReturn(Optional.empty());
        when(dailyMetricsRepository.findTrendsSince(LocalDate.of(2026, 5, 16))).thenReturn(List.of());

        AdminSummaryMetricsDto summary = service.getSummaryMetrics();

        assertEquals(10L, summary.totalUsers());
        assertEquals(8L, summary.activeUsers());
        assertEquals("DEGRADED (SQLException)", summary.dbStatus());
        assertFalse(summary.dbStatus().contains("supersecret"));
        assertEquals(LocalDate.of(2026, 6, 15), summary.lastCalculatedAt().toLocalDate());

        List<AdminVolumeTrendDto> trends = service.getVolumeTrends(0);
        assertEquals(1, trends.size());
        assertEquals(LocalDate.of(2026, 6, 15), trends.getFirst().date());
        assertTrue(trends.getFirst().expenseAmount().compareTo(new BigDecimal("1234.50")) == 0);
    }
}
