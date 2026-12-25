/**
 * @file FinancialCharts.tsx
 * @description Refined neobank-grade SVG financial charts for the ExpenseTracker Analytics view:
 * 1. CategoryDonutChart - Interactive tap-to-focus donut with exact amount + percentage legend & Other rollup.
 * 2. SpendTrendChart - Interactive 7D / 14D / 30D cubic spline area chart with summary KPI strip & day inspector.
 * 3. RecurringSplitChart - Proportional recurring vs discretionary bar with counts & hairline split summary.
 * 4. DayOfWeekChart - Weekly spending cadence bar histogram with weekend/weekday badge.
 * 5. BudgetVsActualChart - Clean non-overlapping budget utilization rows with semantic danger/warning/success tones.
 */

import React, { useMemo, useState } from 'react';
import { StyleSheet, View, useWindowDimensions, TouchableOpacity } from 'react-native';
import { ThemedText as Text } from './ThemedText';
import { Ionicons } from '@expo/vector-icons';
import Svg, {
  Path,
  Circle,
  G,
  Line,
  Defs,
  LinearGradient,
  Stop,
} from 'react-native-svg';
import { useAuth } from '../context/AuthContext';
import { Colors, getCategoryColor, getCategoryIconName } from '../constants/theme';
import { getCurrencySymbol } from '../services/currency';
import { toDateOnly, toLocalDateString } from '../utils/date';

const EMPTY_EXPENSES: readonly never[] = [];
const EMPTY_BUDGETS: readonly never[] = [];

function stripTrailingCount(label: string): string {
  if (!label.endsWith(')')) return label;
  const openIdx = label.lastIndexOf('(');
  if (openIdx < 0) return label;
  const digits = label.slice(openIdx + 1, -1);
  if (!digits || !/^\d+$/.test(digits)) return label;
  let cut = openIdx;
  while (cut > 0 && /\s/.test(label[cut - 1])) cut--;
  return label.slice(0, cut);
}

function formatCompact(num: number, symbol: string, stealth = false): string {
  if (stealth) return `${symbol}••••`;
  try {
    if (Number.isNaN(num)) return `${symbol}0`;
    if (num >= 1000000) return `${symbol}${(num / 1000000).toFixed(1)}M`;
    if (num >= 1000) return `${symbol}${(num / 1000).toFixed(1)}k`;
    return `${symbol}${Math.round(num)}`;
  } catch {
    return `${symbol}0`;
  }
}

function formatWhole(num: number, symbol: string, stealth = false): string {
  if (stealth) return `${symbol}•••••`;
  return `${symbol}${Math.round(num || 0).toLocaleString('en-IN')}`;
}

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
          <Text style={[styles.chartTitle, { color: c.text }]}>Spend by Category</Text>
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
                <View style={[styles.legendIconDot, { backgroundColor: cat.color + '20' }]}>
                  <Ionicons name={getCategoryIconName(cat.name)} size={12} color={cat.color} />
                </View>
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

// ─────────────────────────────────────────────────────────────────────────────
// 2. SPEND TREND AREA CHART (Interactive 7D / 14D / 30D with KPI Strip)
// ─────────────────────────────────────────────────────────────────────────────

interface SpendTrendChartProps {
  expenses: Array<{
    amount: number;
    expenseDate: string;
  }>;
}

type TrendRange = 7 | 14 | 30;
const TREND_RANGES: TrendRange[] = [7, 14, 30];

export const SpendTrendChart: React.FC<SpendTrendChartProps> = React.memo(({ expenses }) => {
  const { theme, currency, isStealthMode, themeColors } = useAuth();
  const c = themeColors || Colors[theme];
  const currSym = getCurrencySymbol(currency);
  const { width: windowWidth } = useWindowDimensions();

  const [rangeDays, setRangeDays] = useState<TrendRange>(14);
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);

  const chartHeight = 132;
  const chartInnerWidth = Math.min(windowWidth - (windowWidth >= 1024 ? 64 : 32) - 44, 800);

  const { points, linePath, areaPath, maxVal, totalRange, avgDaily, dayBuckets } = useMemo(() => {
    const safeExpenses = expenses || EMPTY_EXPENSES;
    const now = new Date();
    const buckets: { label: string; shortDate: string; amount: number; dateStr: string }[] = [];
    const bucketMap = new Map<string, number>();

    for (let i = rangeDays - 1; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(d.getDate() - i);
      const dateStr = toLocalDateString(d);
      const label = d.toLocaleDateString('en-US', { weekday: 'short' }).slice(0, 2);
      const shortDate = i === 0
        ? 'Today'
        : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      buckets.push({ label, shortDate, amount: 0, dateStr });
      bucketMap.set(dateStr, buckets.length - 1);
    }

    for (let i = 0; i < safeExpenses.length; i++) {
      const e = safeExpenses[i];
      if (!e.expenseDate) continue;
      const dateOnly = toDateOnly(e.expenseDate) || e.expenseDate;
      const idx = bucketMap.get(dateOnly);
      if (idx !== undefined) {
        buckets[idx].amount += Math.max(0, Number(e.amount || 0));
      }
    }

    const sum = buckets.reduce((acc, b) => acc + b.amount, 0);
    const calculatedMax = Math.max(...buckets.map((d) => d.amount), 1);
    const stepX = chartInnerWidth / Math.max(1, rangeDays - 1);

    const pts = buckets.map((d, i) => {
      const x = i * stepX;
      const y = chartHeight - (d.amount / calculatedMax) * (chartHeight - 26) - 12;
      return { x, y, amount: d.amount, label: d.label, shortDate: d.shortDate };
    });

    let lPath = `M ${pts[0].x} ${pts[0].y}`;
    for (let i = 1; i < pts.length; i++) {
      const prev = pts[i - 1];
      const curr = pts[i];
      const cpX = prev.x + (curr.x - prev.x) / 2;
      lPath += ` C ${cpX} ${prev.y}, ${cpX} ${curr.y}, ${curr.x} ${curr.y}`;
    }

    const aPath = `${lPath} L ${pts[pts.length - 1].x} ${chartHeight} L ${pts[0].x} ${chartHeight} Z`;

    return {
      points: pts,
      linePath: lPath,
      areaPath: aPath,
      maxVal: buckets.reduce((m, b) => Math.max(m, b.amount), 0),
      totalRange: sum,
      avgDaily: sum / rangeDays,
      dayBuckets: buckets,
    };
  }, [expenses, chartInnerWidth, rangeDays]);

  const activePoint = selectedIdx !== null && points[selectedIdx] ? points[selectedIdx] : null;
  const midIdx = Math.floor(dayBuckets.length / 2);

  return (
    <View style={[styles.chartCard, { backgroundColor: c.card, borderColor: c.border }]}>
      <View style={styles.chartHeaderRow}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.chartTitle, { color: c.text }]}>Spending Velocity</Text>
          <Text style={[styles.chartSub, { color: c.textMuted }]}>
            {activePoint
              ? `${activePoint.shortDate}: ${formatWhole(activePoint.amount, currSym, isStealthMode)}`
              : `Daily outflow · last ${rangeDays} days`}
          </Text>
        </View>

        <View style={[styles.rangePillRail, { backgroundColor: c.fillSubtle }]}>
          {TREND_RANGES.map((days) => {
            const active = rangeDays === days;
            return (
              <TouchableOpacity
                key={days}
                onPress={() => {
                  setRangeDays(days);
                  setSelectedIdx(null);
                }}
                style={[styles.rangePillBtn, active && { backgroundColor: c.primary }]}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
              >
                <Text style={[styles.rangePillText, { color: active ? c.onPrimary : c.textMuted }]}>
                  {days}D
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {/* Compact 3-column KPI Strip */}
      <View style={[styles.kpiStrip, { borderColor: c.border }]}>
        <View style={styles.kpiCell}>
          <Text style={[styles.kpiLabel, { color: c.textMuted }]}>{rangeDays}D TOTAL</Text>
          <Text style={[styles.kpiValue, { color: c.text }]}>
            {formatCompact(totalRange, currSym, isStealthMode)}
          </Text>
        </View>
        <View style={[styles.kpiDivider, { backgroundColor: c.border }]} />
        <View style={styles.kpiCell}>
          <Text style={[styles.kpiLabel, { color: c.textMuted }]}>AVG / DAY</Text>
          <Text style={[styles.kpiValue, { color: c.highlight }]}>
            {formatCompact(avgDaily, currSym, isStealthMode)}
          </Text>
        </View>
        <View style={[styles.kpiDivider, { backgroundColor: c.border }]} />
        <View style={styles.kpiCell}>
          <Text style={[styles.kpiLabel, { color: c.textMuted }]}>PEAK DAY</Text>
          <Text style={[styles.kpiValue, { color: c.accent }]}>
            {formatCompact(maxVal, currSym, isStealthMode)}
          </Text>
        </View>
      </View>

      <View style={styles.svgWrap}>
        <Svg width={chartInnerWidth} height={chartHeight}>
          <Defs>
            <LinearGradient id="trendAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={c.primary} stopOpacity="0.32" />
              <Stop offset="1" stopColor={c.primary} stopOpacity="0.01" />
            </LinearGradient>
          </Defs>

          {[0.25, 0.5, 0.75].map((ratio) => (
            <Line
              key={ratio}
              x1="0"
              y1={chartHeight * ratio}
              x2={chartInnerWidth}
              y2={chartHeight * ratio}
              stroke={c.border}
              strokeDasharray="3,4"
              strokeWidth="1"
            />
          ))}

          <Path d={areaPath} fill="url(#trendAreaGrad)" />
          <Path d={linePath} fill="none" stroke={c.primary} strokeWidth="2.5" strokeLinecap="round" />

          {activePoint && (
            <Line
              x1={activePoint.x}
              y1={8}
              x2={activePoint.x}
              y2={chartHeight}
              stroke={c.highlight}
              strokeWidth="1.2"
              strokeDasharray="2,3"
            />
          )}

          {points.map((p, i) => {
            const isSelected = selectedIdx === i;
            if (!isSelected && (p.amount <= 0 || rangeDays === 30)) return null;
            return (
              <Circle
                key={i}
                cx={p.x}
                cy={p.y}
                r={isSelected ? '5' : '3.2'}
                fill={isSelected ? c.highlight : c.primary}
                stroke={c.card}
                strokeWidth="1.8"
              />
            );
          })}
        </Svg>
      </View>

      {/* Clean non-overlapping X-axis */}
      {rangeDays === 7 ? (
        <View style={styles.xAxisRow}>
          {dayBuckets.map((d, i) => {
            const isSelected = selectedIdx === i;
            const isToday = i === dayBuckets.length - 1;
            return (
              <TouchableOpacity
                key={d.dateStr}
                onPress={() => setSelectedIdx(isSelected ? null : i)}
                hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }}
                style={styles.xAxisBtn}
              >
                <Text
                  style={[
                    styles.xAxisLabel,
                    { color: isSelected ? c.highlight : isToday ? c.primary : c.textMuted },
                  ]}
                >
                  {d.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      ) : (
        <View style={styles.xAxisSummaryRow}>
          <Text style={[styles.xAxisDateText, { color: c.textMuted }]}>{dayBuckets[0]?.shortDate}</Text>
          <Text style={[styles.xAxisDateText, { color: c.textMuted }]}>{dayBuckets[midIdx]?.shortDate}</Text>
          <Text style={[styles.xAxisDateText, { color: c.primary }]}>{dayBuckets[dayBuckets.length - 1]?.shortDate}</Text>
        </View>
      )}
    </View>
  );
});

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
      <Text style={[styles.chartTitle, { color: c.text }]}>Spend Composition</Text>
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
          <Text style={[styles.chartTitle, { color: c.text }]}>Weekly Spending Cadence</Text>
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

// ─────────────────────────────────────────────────────────────────────────────
// 5. BUDGET VS ACTUAL GOVERNANCE BARS
// ─────────────────────────────────────────────────────────────────────────────

export interface BudgetVsActualItem {
  budgetId?: number;
  categoryId: number;
  categoryName: string;
  limit: number;
  budgetAmount?: number;
  spent: number;
  currentSpending?: number;
  percentage?: number;
  period?: string;
  intervalDays?: number;
  startDate?: string;
  endDate?: string;
}

interface BudgetVsActualProps {
  budgets: Array<BudgetVsActualItem>;
  onEditBudget?: (budget: BudgetVsActualItem) => void;
  onDeleteBudget?: (budget: BudgetVsActualItem) => void;
}

export const BudgetVsActualChart: React.FC<BudgetVsActualProps> = React.memo(({ budgets, onEditBudget, onDeleteBudget }) => {
  const { theme, currency, isStealthMode, themeColors } = useAuth();
  const c = themeColors || Colors[theme];
  const currSym = getCurrencySymbol(currency);

  const safeBudgets = budgets || EMPTY_BUDGETS;

  if (safeBudgets.length === 0) {
    return (
      <View style={[styles.emptyChartBox, { backgroundColor: c.card, borderColor: c.border }]}>
        <Ionicons name="shield-checkmark-outline" size={24} color={c.textMuted} style={{ marginBottom: 6 }} />
        <Text style={[styles.emptyChartText, { color: c.textMuted }]}>
          No category budgets set. Add spending caps from the Add tab.
        </Text>
      </View>
    );
  }

  return (
    <View style={[styles.chartCard, { backgroundColor: c.card, borderColor: c.border }]}>
      <View style={styles.chartHeaderRow}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.chartTitle, { color: c.text }]}>Budget vs Actual</Text>
          <Text style={[styles.chartSub, { color: c.textMuted }]}>Active spending caps and utilization</Text>
        </View>
        <View style={[styles.pillBadge, { backgroundColor: c.accent + '1A' }]}>
          <Text style={[styles.pillBadgeText, { color: c.accent }]}>{safeBudgets.length} Caps</Text>
        </View>
      </View>

      <View style={styles.budgetList}>
        {safeBudgets.slice(0, 8).map((b, i) => {
          const limit = Math.max(1, Number(b.limit ?? b.budgetAmount ?? 0));
          const spent = Math.max(0, Number(b.spent ?? b.currentSpending ?? 0));
          const pct = Math.min(Math.round((spent / limit) * 100), 200);
          const isOver = spent > limit;
          const isNear = !isOver && pct >= 80;
          const barColor = isOver ? c.danger : isNear ? c.warning : c.success;
          const isLast = i === Math.min(safeBudgets.length, 8) - 1;

          return (
            <View
              key={b.budgetId ?? b.categoryId ?? i}
              style={[
                styles.budgetRow,
                !isLast && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.border, paddingBottom: 14 },
              ]}
            >
              {/* Row 1: Category + Period badge on left, Edit/Delete actions on right */}
              <View style={styles.budgetTopRow}>
                <View style={styles.budgetTitleGroup}>
                  <View style={[styles.budgetIconBadge, { backgroundColor: barColor + '1A' }]}>
                    <Ionicons name={getCategoryIconName(b.categoryName)} size={14} color={barColor} />
                  </View>
                  <Text style={[styles.budgetName, { color: c.text }]} numberOfLines={1}>
                    {b.categoryName}
                  </Text>
                  {b.period && (
                    <View style={[styles.periodPill, { backgroundColor: c.fillSubtle }]}>
                      <Text style={[styles.periodPillText, { color: c.textMuted }]}>
                        {b.period === 'CUSTOM' ? `${b.intervalDays || 30}d` : b.period}
                      </Text>
                    </View>
                  )}
                </View>

                <View style={styles.budgetActions}>
                  {onEditBudget && (
                    <TouchableOpacity
                      onPress={() => onEditBudget(b)}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      accessibilityLabel="Edit Budget"
                      style={[styles.budgetActionBtn, { backgroundColor: c.highlight + '14' }]}
                    >
                      <Ionicons name="pencil" size={13} color={c.highlight} />
                    </TouchableOpacity>
                  )}
                  {onDeleteBudget && (
                    <TouchableOpacity
                      onPress={() => onDeleteBudget(b)}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      accessibilityLabel="Delete Budget"
                      style={[styles.budgetActionBtn, { backgroundColor: c.danger + '14' }]}
                    >
                      <Ionicons name="trash-outline" size={13} color={c.danger} />
                    </TouchableOpacity>
                  )}
                </View>
              </View>

              {/* Row 2: Progress bar */}
              <View style={[styles.budgetTrack, { backgroundColor: c.trackBg }]}>
                <View
                  style={[
                    styles.budgetFill,
                    {
                      width: `${Math.min(pct, 100)}%`,
                      backgroundColor: barColor,
                    },
                  ]}
                />
              </View>

              {/* Row 3: Utilization + Figures */}
              <View style={styles.budgetFootRow}>
                <Text style={[styles.budgetPctText, { color: barColor }]}>
                  {pct}% {isOver ? '· Exceeded' : isNear ? '· Near limit' : '· On track'}
                </Text>
                <Text style={[styles.budgetFigures, { color: isOver ? c.danger : c.textMuted }]}>
                  {formatWhole(spent, currSym, isStealthMode)} / {formatWhole(limit, currSym, isStealthMode)}
                </Text>
              </View>
            </View>
          );
        })}
        {safeBudgets.length > 8 && (
          <Text style={[styles.chartSub, { color: c.textMuted, marginBottom: 0, textAlign: 'center' }]}>
            Showing 8 of {safeBudgets.length} active category budgets
          </Text>
        )}
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  chartCard: {
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 20,
    marginBottom: 14,
    maxWidth: 1100,
    width: '100%',
    alignSelf: 'center',
  },
  emptyChartBox: {
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 28,
    marginBottom: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyChartText: {
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
  },
  chartTitle: {
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  chartSub: {
    fontSize: 12,
    marginTop: 2,
    marginBottom: 16,
  },
  chartHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 10,
  },
  pillBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  pillBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.2,
    fontVariant: ['tabular-nums'],
  },
  // Donut
  donutContainer: {
    alignItems: 'center',
    gap: 18,
  },
  donutSvgWrap: {
    position: 'relative',
    width: 156,
    height: 156,
    justifyContent: 'center',
    alignItems: 'center',
  },
  donutCenter: {
    position: 'absolute',
    alignItems: 'center',
    maxWidth: 96,
  },
  donutCenterLabel: {
    fontSize: 10,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  donutCenterAmt: {
    fontSize: 17,
    fontWeight: '900',
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  donutCenterSub: {
    fontSize: 11,
    fontWeight: '700',
    marginTop: 1,
    fontVariant: ['tabular-nums'],
  },
  legendList: {
    width: '100%',
    gap: 6,
  },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 7,
    paddingHorizontal: 8,
    gap: 8,
  },
  legendIconDot: {
    width: 24,
    height: 24,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  legendName: {
    flex: 1,
    fontSize: 13,
    fontWeight: '700',
  },
  legendAmt: {
    fontSize: 13,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  legendPctPill: {
    minWidth: 40,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 999,
    alignItems: 'center',
  },
  legendPctText: {
    fontSize: 11,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  // Trend
  rangePillRail: {
    flexDirection: 'row',
    borderRadius: 999,
    padding: 3,
    gap: 2,
  },
  rangePillBtn: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  rangePillText: {
    fontSize: 11,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  kpiStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    marginBottom: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  kpiCell: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
  },
  kpiLabel: {
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  kpiValue: {
    fontSize: 14,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  kpiDivider: {
    width: StyleSheet.hairlineWidth,
    height: 26,
  },
  svgWrap: {
    alignItems: 'center',
    marginVertical: 4,
  },
  xAxisRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 6,
  },
  xAxisBtn: {
    flex: 1,
    alignItems: 'center',
  },
  xAxisLabel: {
    fontSize: 11,
    fontWeight: '700',
  },
  xAxisSummaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 6,
    paddingHorizontal: 2,
  },
  xAxisDateText: {
    fontSize: 11,
    fontWeight: '700',
  },
  // Split
  splitBarTrack: {
    height: 12,
    borderRadius: 999,
    flexDirection: 'row',
    overflow: 'hidden',
    marginBottom: 16,
  },
  splitBarFill: {
    height: '100%',
  },
  splitSummaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  splitSummaryCol: {
    flex: 1,
    alignItems: 'center',
    gap: 3,
  },
  splitLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  splitItemLabel: {
    fontSize: 11,
    fontWeight: '700',
  },
  splitItemTitle: {
    fontSize: 16,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  splitItemSub: {
    fontSize: 11,
    fontWeight: '600',
  },
  // Day of Week
  dowRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    paddingTop: 6,
  },
  dowCol: {
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  dowValText: {
    fontSize: 10,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  dowBarBg: {
    width: 22,
    borderRadius: 11,
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  dowBarFill: {
    width: '100%',
    borderRadius: 11,
  },
  dowLabel: {
    fontSize: 11,
  },
  // Budget vs Actual
  budgetList: {
    gap: 14,
  },
  budgetRow: {
    gap: 8,
  },
  budgetTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  budgetTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
    minWidth: 0,
  },
  budgetIconBadge: {
    width: 28,
    height: 28,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  budgetName: {
    fontSize: 14,
    fontWeight: '700',
    flexShrink: 1,
  },
  periodPill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  periodPillText: {
    fontSize: 10,
    fontWeight: '700',
  },
  budgetActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  budgetActionBtn: {
    width: 28,
    height: 28,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  budgetTrack: {
    height: 8,
    borderRadius: 999,
    overflow: 'hidden',
  },
  budgetFill: {
    height: '100%',
    borderRadius: 999,
  },
  budgetFootRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  budgetPctText: {
    fontSize: 11.5,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  budgetFigures: {
    fontSize: 12,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
});
