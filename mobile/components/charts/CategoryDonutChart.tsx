/**
 * @file CategoryDonutChart.tsx
 * @description Interactive tap-to-focus category allocation donut chart (SRP).
 */
import React, { useMemo, useState } from 'react';
import { View, TouchableOpacity } from 'react-native';
import { ThemedText as Text } from '../primitives/ThemedText';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Path, Circle, G } from 'react-native-svg';
import { useAuth } from '../../context/auth/AuthContext';
import { Colors, getCategoryColor, getCategoryIconName } from '../../constants/theme';
import { getCurrencySymbol } from '../../services/currency';
import { EMPTY_EXPENSES, formatCompact, formatWhole, stripTrailingCount } from './chartFormatters';
import { styles } from './chartStyles';

// ─────────────────────────────────────────────────────────────────────────────
// 1. CATEGORY DONUT / RING CHART (Interactive tap-to-inspect)
// ─────────────────────────────────────────────────────────────────────────────

interface DonutChartProps {
  expenses: Array<{
    amount: number;
    categoryName?: string;
  }>;
}

export const CategoryDonutChart: React.FC<DonutChartProps> = React.memo(({ expenses }) => {
  const { theme, currency, isStealthMode, themeColors } = useAuth();
  const c = themeColors || Colors[theme];
  const currSym = getCurrencySymbol(currency);
  const [selectedName, setSelectedName] = useState<string | null>(null);

  const { slices, total, categoryCount } = useMemo(() => {
    const safeExpenses = expenses || EMPTY_EXPENSES;
    const categoryTotals: Record<string, number> = {};
    let tot = 0;

    for (let i = 0; i < safeExpenses.length; i++) {
      const e = safeExpenses[i];
      const cat = e.categoryName || 'General';
      const amt = Math.max(0, Number(e.amount || 0));
      categoryTotals[cat] = (categoryTotals[cat] || 0) + amt;
      tot += amt;
    }

    const sorted = Object.entries(categoryTotals)
      .map(([name, amount]) => ({
        name,
        amount,
        pct: tot > 0 ? (amount / tot) * 100 : 0,
        color: getCategoryColor(name, undefined, c.paletteColors).color,
      }))
      .sort((a, b) => b.amount - a.amount);

    const top = sorted.slice(0, 5);
    if (sorted.length > 5) {
      const restAmt = sorted.slice(5).reduce((acc, item) => acc + item.amount, 0);
      if (restAmt > 0) {
        top.push({
          name: `Other (${sorted.length - 5})`,
          amount: restAmt,
          pct: tot > 0 ? (restAmt / tot) * 100 : 0,
          color: c.textMuted,
        });
      }
    }

    return { slices: top, total: tot, categoryCount: sorted.length };
  }, [expenses, c.paletteColors, c.textMuted]);

  const focusedSlice = useMemo(
    () => (selectedName ? slices.find((s) => s.name === selectedName) ?? null : null),
    [selectedName, slices]
  );

  if (slices.length === 0 || total === 0) {
    return (
      <View style={[styles.emptyChartBox, { backgroundColor: c.card, borderColor: c.border }]}>
        <Ionicons name="pie-chart-outline" size={24} color={c.textMuted} style={{ marginBottom: 6 }} />
        <Text style={[styles.emptyChartText, { color: c.textMuted }]}>No category spending recorded yet.</Text>
      </View>
    );
  }

  const size = 156;
  const strokeWidth = 20;
  const radius = (size - strokeWidth - 6) / 2;
  const circumference = 2 * Math.PI * radius;
  const gapPct = slices.length > 1 ? 0.9 : 0;

  let currentPct = 0;

  return (
    <View style={[styles.chartCard, { backgroundColor: c.card, borderColor: c.border }]}>
      <View style={styles.chartHeaderRow}>
        <View style={{ flex: 1 }}>
          <Text display style={[styles.chartTitle, { color: c.text }]}>Spend by category</Text>
          <Text style={[styles.chartSub, { color: c.textMuted }]}>
            {focusedSlice ? 'Tap again to view total' : `Tap any category to inspect · ${categoryCount} active`}
          </Text>
        </View>
        {focusedSlice && (
          <TouchableOpacity
            onPress={() => setSelectedName(null)}
            style={[styles.pillBadge, { backgroundColor: c.fillSubtle }]}
            accessibilityRole="button"
            accessibilityLabel="Reset category selection"
          >
            <Text style={[styles.pillBadgeText, { color: c.textMuted }]}>Reset</Text>
          </TouchableOpacity>
        )}
      </View>

      <View style={styles.donutContainer}>
        <View style={styles.donutSvgWrap}>
          <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
            <G transform={`rotate(-90 ${size / 2} ${size / 2})`}>
              <Circle
                cx={size / 2}
                cy={size / 2}
                r={radius}
                stroke={c.trackBg}
                strokeWidth={strokeWidth}
                fill="none"
              />
              {slices.map((cat) => {
                const effectivePct = Math.max(0.5, cat.pct - gapPct);
                const strokeDashoffset = circumference - (circumference * effectivePct) / 100;
                const angle = (currentPct / 100) * 360;
                currentPct += cat.pct;
                const isSelected = focusedSlice?.name === cat.name;
                const isDimmed = Boolean(focusedSlice && !isSelected);

                return (
                  <Circle
                    key={cat.name}
                    cx={size / 2}
                    cy={size / 2}
                    r={radius}
                    stroke={cat.color}
                    strokeWidth={isSelected ? strokeWidth + 3 : strokeWidth}
                    strokeOpacity={isDimmed ? 0.25 : 1}
                    strokeDasharray={`${circumference} ${circumference}`}
                    strokeDashoffset={strokeDashoffset}
                    transform={`rotate(${angle} ${size / 2} ${size / 2})`}
                    fill="none"
                    strokeLinecap="butt"
                  />
                );
              })}
            </G>
          </Svg>
          <View style={styles.donutCenter} pointerEvents="none">
            <Text style={[styles.donutCenterLabel, { color: focusedSlice ? focusedSlice.color : c.textMuted }]} numberOfLines={1}>
              {focusedSlice ? stripTrailingCount(focusedSlice.name) : 'Total'}
            </Text>
            <Text style={[styles.donutCenterAmt, { color: c.text }]}>
              {formatCompact(focusedSlice ? focusedSlice.amount : total, currSym, isStealthMode)}
            </Text>
            {focusedSlice && (
              <Text style={[styles.donutCenterSub, { color: c.textMuted }]}>
                {focusedSlice.pct.toFixed(1)}%
              </Text>
            )}
          </View>
        </View>

        <View style={styles.legendList}>
          {slices.map((cat) => {
            const isSelected = focusedSlice?.name === cat.name;
            const isDimmed = Boolean(focusedSlice && !isSelected);
            return (
              <TouchableOpacity
                key={cat.name}
                activeOpacity={0.75}
                onPress={() => setSelectedName(isSelected ? null : cat.name)}
                style={[
                  styles.legendRow,
                  isSelected && { backgroundColor: cat.color + '16', borderRadius: 12 },
                  isDimmed && { opacity: 0.45 },
                ]}
                accessibilityRole="button"
                accessibilityLabel={`${cat.name}: ${cat.pct.toFixed(0)} percent`}
              >
                <View style={[styles.legendIconDot, { backgroundColor: cat.color }]} />
                <Text style={[styles.legendName, { color: c.text }]} numberOfLines={1}>
                  {cat.name}
                </Text>
                <Text style={[styles.legendAmt, { color: c.text }]}>
                  {formatCompact(cat.amount, currSym, isStealthMode)}
                </Text>
                <View style={[styles.legendPctPill, { backgroundColor: cat.color + '18' }]}>
                  <Text style={[styles.legendPctText, { color: cat.color }]}>
                    {cat.pct.toFixed(0)}%
                  </Text>
                </View>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>
    </View>
  );
});
CategoryDonutChart.displayName = 'CategoryDonutChart';
