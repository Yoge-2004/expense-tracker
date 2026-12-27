/**
 * @file DayOfWeekChart.tsx
 * @description Weekly spending cadence bar histogram with weekend/weekday badge (SRP).
 */
import React, { useMemo } from 'react';
import { View } from 'react-native';
import { ThemedText as Text } from '../primitives/ThemedText';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../context/auth/AuthContext';
import { Colors } from '../../constants/theme';
import { getCurrencySymbol } from '../../services/currency';
import { toDateOnly } from '../../utils/date';
import { EMPTY_EXPENSES, formatCompact } from './chartFormatters';
import { styles } from './chartStyles';

// ─────────────────────────────────────────────────────────────────────────────
// 4. DAY OF WEEK HABITS (Sun-Sat Bar Histogram)
// ─────────────────────────────────────────────────────────────────────────────

interface DayOfWeekProps {
  expenses: Array<{
    amount: number;
    expenseDate: string;
  }>;
}

const DOW_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const DayOfWeekChart: React.FC<DayOfWeekProps> = React.memo(({ expenses }) => {
  const { theme, currency, isStealthMode, themeColors } = useAuth();
  const c = themeColors || Colors[theme];
  const currSym = getCurrencySymbol(currency);

  const { dowTotals, maxDayVal, peakDayIdx, weekendBiasLabel } = useMemo(() => {
    const safeExpenses = expenses || EMPTY_EXPENSES;
    const totals = [0, 0, 0, 0, 0, 0, 0];

    for (let i = 0; i < safeExpenses.length; i++) {
      const e = safeExpenses[i];
      if (!e.expenseDate) continue;
      let day = -1;
      const parts = e.expenseDate.split('T')[0].split('-');
      if (parts.length === 3) {
        const y = Number.parseInt(parts[0], 10);
        const m = Number.parseInt(parts[1], 10) - 1;
        const d = Number.parseInt(parts[2], 10);
        if (!Number.isNaN(y) && !Number.isNaN(m) && !Number.isNaN(d)) {
          day = new Date(y, m, d).getDay();
        }
      }
      if (day === -1) {
        const dt = new Date(e.expenseDate);
        day = Number.isNaN(dt.getTime()) ? -1 : dt.getDay();
      }
      if (day >= 0 && day <= 6) {
        totals[day] += Math.max(0, Number(e.amount || 0));
      }
    }

    const calculatedMax = Math.max(...totals, 1);
    const highestVal = Math.max(...totals);
    const peakIdx = highestVal > 0 ? totals.indexOf(highestVal) : -1;
    const wkndAvg = (totals[0] + totals[6]) / 2;
    const wkdyAvg = (totals[1] + totals[2] + totals[3] + totals[4] + totals[5]) / 5;
    let biasLabel = 'Balanced';
    if (wkdyAvg > 0 && wkndAvg > wkdyAvg * 1.15) {
      biasLabel = `Wknd ${(wkndAvg / wkdyAvg).toFixed(1)}×`;
    } else if (wkndAvg > 0 && wkdyAvg > wkndAvg * 1.15) {
      biasLabel = 'Weekday heavy';
    }

    return { dowTotals: totals, maxDayVal: calculatedMax, peakDayIdx: peakIdx, weekendBiasLabel: biasLabel };
  }, [expenses]);

  const barMaxHeight = 92;

  return (
    <View style={[styles.chartCard, { backgroundColor: c.card, borderColor: c.border }]}>
      <View style={styles.chartHeaderRow}>
        <View style={{ flex: 1 }}>
          <Text display style={[styles.chartTitle, { color: c.text }]}>Weekly spending cadence</Text>
          <Text style={[styles.chartSub, { color: c.textMuted }]}>
            {peakDayIdx >= 0 ? `Heaviest spend on ${DOW_NAMES[peakDayIdx]}` : 'Total spend by day of week'}
          </Text>
        </View>
        <View style={[styles.pillBadge, { backgroundColor: c.highlight + '1A' }]}>
          <Text style={[styles.pillBadgeText, { color: c.highlight }]}>{weekendBiasLabel}</Text>
        </View>
      </View>

      <View style={styles.dowRow}>
        {DOW_NAMES.map((name, i) => {
          const val = dowTotals[i];
          const heightPct = (val / maxDayVal) * barMaxHeight;
          const isHighest = i === peakDayIdx;
          const palette = Array.isArray(c.paletteColors) && c.paletteColors.length >= 7
            ? c.paletteColors
            : [c.primary, c.accent, c.highlight, c.teal, c.warning, c.gold, c.primary];
          const dayColor = isHighest ? c.primary : palette[i % palette.length];

          return (
            <View key={name} style={styles.dowCol}>
              <Text style={[styles.dowValText, { color: isHighest ? c.text : c.textMuted }]} numberOfLines={1}>
                {val > 0 ? formatCompact(val, currSym, isStealthMode) : '·'}
              </Text>
              <View style={[styles.dowBarBg, { height: barMaxHeight, backgroundColor: c.trackBg }]}>
                <View
                  style={[
                    styles.dowBarFill,
                    {
                      height: Math.max(heightPct, val > 0 ? 8 : 0),
                      backgroundColor: dayColor,
                      opacity: isHighest ? 1 : 0.72,
                    },
                  ]}
                />
              </View>
              <Text
                style={[
                  styles.dowLabel,
                  { color: isHighest ? c.text : c.textMuted, fontWeight: isHighest ? '800' : '600' },
                ]}
              >
                {name}
              </Text>
            </View>
          );
        })}
      </View>
    </View>
  );
});
DayOfWeekChart.displayName = 'DayOfWeekChart';
