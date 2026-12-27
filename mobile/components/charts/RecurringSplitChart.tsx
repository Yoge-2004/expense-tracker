/**
 * @file RecurringSplitChart.tsx
 * @description Proportional recurring vs discretionary spending split bar (SRP).
 */
import React, { useMemo } from 'react';
import { View } from 'react-native';
import { ThemedText as Text } from '../primitives/ThemedText';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../context/auth/AuthContext';
import { Colors } from '../../constants/theme';
import { getCurrencySymbol } from '../../services/currency';
import { EMPTY_EXPENSES, formatCompact, formatWhole } from './chartFormatters';
import { styles } from './chartStyles';

// ─────────────────────────────────────────────────────────────────────────────
// 3. RECURRING VS ONE-TIME SPLIT
// ─────────────────────────────────────────────────────────────────────────────

interface RecurringSplitProps {
  expenses: Array<{
    amount: number;
    isRecurring?: boolean;
    recurring?: boolean;
    frequency?: string;
  }>;
}

export const RecurringSplitChart: React.FC<RecurringSplitProps> = React.memo(({ expenses }) => {
  const { theme, currency, isStealthMode, themeColors } = useAuth();
  const c = themeColors || Colors[theme];
  const currSym = getCurrencySymbol(currency);

  const { recurring, onetime, recCount, oneCount, recPct, onePct } = useMemo(() => {
    const safeExpenses = expenses || EMPTY_EXPENSES;
    let rec = 0;
    let one = 0;
    let rCount = 0;
    let oCount = 0;

    for (let i = 0; i < safeExpenses.length; i++) {
      const e = safeExpenses[i];
      const amt = Math.max(0, Number(e.amount || 0));
      if (e.isRecurring || e.recurring || e.frequency) {
        rec += amt;
        rCount += 1;
      } else {
        one += amt;
        oCount += 1;
      }
    }

    const tot = rec + one;
    return {
      recurring: rec,
      onetime: one,
      recCount: rCount,
      oneCount: oCount,
      recPct: tot > 0 ? (rec / tot) * 100 : 0,
      onePct: tot > 0 ? (one / tot) * 100 : 0,
    };
  }, [expenses]);

  return (
    <View style={[styles.chartCard, { backgroundColor: c.card, borderColor: c.border }]}>
      <Text display style={[styles.chartTitle, { color: c.text }]}>Spend composition</Text>
      <Text style={[styles.chartSub, { color: c.textMuted }]}>Recurring commitments vs discretionary spend</Text>

      <View style={[styles.splitBarTrack, { backgroundColor: c.trackBg }]}>
        {recPct > 0 && (
          <View style={[styles.splitBarFill, { width: `${recPct}%`, backgroundColor: c.accent }]} />
        )}
        {recPct > 0 && onePct > 0 && <View style={{ width: 3, backgroundColor: c.card }} />}
        {onePct > 0 && (
          <View style={[styles.splitBarFill, { width: `${onePct}%`, backgroundColor: c.primary }]} />
        )}
      </View>

      <View style={[styles.splitSummaryRow, { borderColor: c.border }]}>
        <View style={styles.splitSummaryCol}>
          <View style={styles.splitLabelRow}>
            <View style={[styles.legendDot, { backgroundColor: c.accent }]} />
            <Text style={[styles.splitItemLabel, { color: c.textMuted }]}>
              Recurring · {recPct.toFixed(0)}%
            </Text>
          </View>
          <Text style={[styles.splitItemTitle, { color: c.text }]}>
            {formatWhole(recurring, currSym, isStealthMode)}
          </Text>
          <Text style={[styles.splitItemSub, { color: c.textMuted }]}>
            {recCount} {recCount === 1 ? 'entry' : 'entries'}
          </Text>
        </View>

        <View style={[styles.kpiDivider, { backgroundColor: c.border }]} />

        <View style={styles.splitSummaryCol}>
          <View style={styles.splitLabelRow}>
            <View style={[styles.legendDot, { backgroundColor: c.primary }]} />
            <Text style={[styles.splitItemLabel, { color: c.textMuted }]}>
              One-time · {onePct.toFixed(0)}%
            </Text>
          </View>
          <Text style={[styles.splitItemTitle, { color: c.text }]}>
            {formatWhole(onetime, currSym, isStealthMode)}
          </Text>
          <Text style={[styles.splitItemSub, { color: c.textMuted }]}>
            {oneCount} {oneCount === 1 ? 'entry' : 'entries'}
          </Text>
        </View>
      </View>
    </View>
  );
});
RecurringSplitChart.displayName = 'RecurringSplitChart';
