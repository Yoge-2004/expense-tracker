package com.example.expensetracker.domain.income.service.pdf;

import com.example.expensetracker.domain.income.mapper.IncomeRules;
import com.example.expensetracker.domain.income.model.Income;
import com.example.expensetracker.domain.income.model.IncomeKind;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/**
 * Immutable financial aggregation snapshot for {@link IncomePdfReportGenerator}.
 * Separates deterministic ledger sorting and KPI arithmetic from OpenPDF rendering (SRP).
 */
record IncomePdfSummary(
        List<Income> sortedIncomes,
        BigDecimal earnedTotal,
        BigDecimal custodyTotal,
        int earnedCount,
        double recurringPct,
        BigDecimal avgEarned,
        String topSrcName,
        BigDecimal topSrcAmt,
        Map<String, BigDecimal> srcTotals,
        Map<String, Integer> srcCounts
) {

    private static final Comparator<Income> INCOME_LEDGER_COMPARATOR = Comparator
            .comparing(Income::getIncomeDate, Comparator.nullsLast(Comparator.reverseOrder()))
            .thenComparing(Income::getId, Comparator.nullsLast(Comparator.reverseOrder()));

    /** Computes sorted ledger rows, earned vs. custody totals, recurring ratio, and top source. */
    static IncomePdfSummary compute(List<Income> rawIncomes) {
        List<Income> incomes = rawIncomes == null ? new ArrayList<>()
                : new ArrayList<>(rawIncomes.stream().filter(Objects::nonNull).toList());
        incomes.sort(INCOME_LEDGER_COMPARATOR);

        BigDecimal earnedTotal = BigDecimal.ZERO;
        BigDecimal custodyTotal = BigDecimal.ZERO;
        int earnedCount = 0;
        int recurringCount = 0;
        Map<String, BigDecimal> srcTotals = new LinkedHashMap<>();
        Map<String, Integer> srcCounts = new LinkedHashMap<>();

        for (Income inc : incomes) {
            BigDecimal amt = inc.getAmount() != null ? inc.getAmount() : BigDecimal.ZERO;
            IncomeKind kind = IncomeRules.effectiveKind(inc);
            if (kind == IncomeKind.CUSTODY) {
                custodyTotal = custodyTotal.add(amt);
            } else if (kind.countsTowardIncome()) {
                earnedTotal = earnedTotal.add(amt);
                earnedCount++;
                if (Boolean.TRUE.equals(inc.getIsRecurring())) {
                    recurringCount++;
                }
                String src = (inc.getSource() != null && !inc.getSource().isBlank())
                        ? inc.getSource().trim() : "General Inflow";
                srcTotals.merge(src, amt, BigDecimal::add);
                srcCounts.merge(src, 1, Integer::sum);
            }
        }

        String topSrcName = "None";
        BigDecimal topSrcAmt = BigDecimal.ZERO;
        for (Map.Entry<String, BigDecimal> entry : srcTotals.entrySet()) {
            int cmp = entry.getValue().compareTo(topSrcAmt);
            if (cmp > 0 || (cmp == 0 && entry.getValue().compareTo(BigDecimal.ZERO) > 0
                    && entry.getKey().compareTo(topSrcName) < 0)) {
                topSrcAmt = entry.getValue();
                topSrcName = entry.getKey();
            }
        }

        BigDecimal avgEarned = earnedCount == 0 ? BigDecimal.ZERO
                : earnedTotal.divide(BigDecimal.valueOf(earnedCount), 2, RoundingMode.HALF_UP);
        double recurringPct = earnedCount == 0 ? 0.0 : (recurringCount * 100.0) / earnedCount;

        return new IncomePdfSummary(
                incomes, earnedTotal, custodyTotal, earnedCount, recurringPct,
                avgEarned, topSrcName, topSrcAmt, srcTotals, srcCounts
        );
    }
}
