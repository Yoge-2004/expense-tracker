/**
 * @file SpendTrendChart.tsx
 * @description Interactive 7D / 14D / 30D cubic spline spending trend chart (SRP).
 */
import React, { useCallback, useMemo, useState } from 'react';
import { LayoutChangeEvent, View, useWindowDimensions, TouchableOpacity } from 'react-native';
import { ThemedText as Text } from '../primitives/ThemedText';
import Svg, { Path, Circle, Line, Defs, LinearGradient, Stop } from 'react-native-svg';
import { useAuth } from '../../context/auth/AuthContext';
import { Colors } from '../../constants/theme';
import { getCurrencySymbol } from '../../services/currency';
import { formatCompact, formatWhole } from './chartFormatters';
import {
  TREND_RANGES,
  buildSpendTrendSeries,
  type SpendTrendExpense,
  type TrendRange,
} from './spendTrendModel';
import { styles } from './chartStyles';

interface SpendTrendChartProps {
  expenses: SpendTrendExpense[];
}

export const SpendTrendChart: React.FC<SpendTrendChartProps> = React.memo(({ expenses }) => {
  const { theme, currency, isStealthMode, themeColors } = useAuth();
  const c = themeColors || Colors[theme];
  const currSym = getCurrencySymbol(currency);
  const { width: windowWidth } = useWindowDimensions();

  const [rangeDays, setRangeDays] = useState<TrendRange>(14);
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [measuredWidth, setMeasuredWidth] = useState<number>(0);

  const handleSvgWrapLayout = useCallback((event: LayoutChangeEvent) => {
    const nextWidth = Math.floor(event.nativeEvent.layout.width);
    if (nextWidth > 0) {
      setMeasuredWidth((prev) => (Math.abs(prev - nextWidth) >= 2 ? nextWidth : prev));
    }
  }, []);

  const chartHeight = 132;
  const fallbackWidth = Math.max(180, Math.min(windowWidth - (windowWidth >= 1024 ? 120 : 68), 440));
  const chartInnerWidth = measuredWidth > 0 ? Math.min(measuredWidth, 800) : fallbackWidth;

  const { points, linePath, areaPath, maxVal, totalRange, avgDaily, dayBuckets } = useMemo(
    () => buildSpendTrendSeries(expenses, rangeDays, chartInnerWidth, chartHeight),
    [expenses, chartInnerWidth, rangeDays]
  );

  const activePoint = selectedIdx !== null && points[selectedIdx] ? points[selectedIdx] : null;
  const midIdx = Math.floor(dayBuckets.length / 2);

  return (
    <View style={[styles.chartCard, { backgroundColor: c.card, borderColor: c.border }]}>
      <View style={styles.chartHeaderRow}>
        <View style={{ flex: 1 }}>
          <Text display style={[styles.chartTitle, { color: c.text }]}>Spending velocity</Text>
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

      <View style={styles.svgWrap} onLayout={handleSvgWrapLayout}>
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
SpendTrendChart.displayName = 'SpendTrendChart';
