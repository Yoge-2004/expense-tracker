/**
 * @file MetricsHeroFlowSection.tsx
 * @description SVG cash-flow sparkline and Income/Expense split bar footer extracted from MetricsHeroCard (SRP).
 */
import React, { memo } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient as SvgGradient, Path, Stop } from 'react-native-svg';
import { ThemedText as Text } from '../../primitives/ThemedText';
import type { ThemeColors } from '../../../constants/theme';
import { SparklineGeometry, metricsMatrixStyles as styles } from './dashboardMetricsStyles';

export interface MetricsHeroFlowSectionProps {
  colors: ThemeColors;
  isLight: boolean;
  currSymbol: string;
  isStealthMode: boolean;
  activeInflow: number;
  activeOutflow: number;
  rawTotalFlow: number;
  inflowPct: number;
  outflowPct: number;
  statusBase: string;
  statusInk: string;
  inflowInk: string;
  outflowInk: string;
  sparkData: SparklineGeometry | null;
  formatMoney: (value: number) => string;
}

/** Renders the hero cash-flow sparkline, proportional split bar, and income/expense totals. */
export const MetricsHeroFlowSection = memo(function MetricsHeroFlowSection({
  colors: c,
  isLight,
  currSymbol,
  isStealthMode,
  activeInflow,
  activeOutflow,
  rawTotalFlow,
  inflowPct,
  outflowPct,
  statusBase,
  statusInk,
  inflowInk,
  outflowInk,
  sparkData,
  formatMoney,
}: MetricsHeroFlowSectionProps) {
  return (
    <>
      {sparkData && (
        <View style={styles.sparkWrap}>
          <Svg width="100%" height={44} viewBox="-6 0 314 44" preserveAspectRatio="none">
            <Defs>
              <SvgGradient id="heroSparkFill" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={statusBase} stopOpacity={isLight ? '0.24' : '0.32'} />
                <Stop offset="1" stopColor={statusBase} stopOpacity="0" />
              </SvgGradient>
            </Defs>
            <Path d={sparkData.area} fill="url(#heroSparkFill)" />
            <Path
              d={sparkData.line}
              stroke={statusInk}
              strokeWidth={2}
              strokeLinecap="round"
              fill="none"
            />
            <Circle
              cx={sparkData.last.x}
              cy={sparkData.last.y}
              r={5.5}
              fill={statusBase}
              fillOpacity={0.28}
            />
            <Circle
              cx={sparkData.last.x}
              cy={sparkData.last.y}
              r={2.8}
              fill={statusInk}
            />
          </Svg>
        </View>
      )}

      <View style={[styles.track, { backgroundColor: c.trackBg }]}>
        {rawTotalFlow > 0 && (
          <>
            <View style={{ width: `${inflowPct}%`, height: '100%', backgroundColor: c.success }} />
            {inflowPct > 0 && outflowPct > 0 && (
              <View style={{ width: 2, height: '100%', backgroundColor: c.cardTotalBg }} />
            )}
            <View style={{ width: `${outflowPct}%`, height: '100%', backgroundColor: c.danger }} />
          </>
        )}
      </View>

      <View style={styles.flowRow}>
        <View style={styles.flowBlock}>
          <Text style={[styles.flowLabel, { color: c.textMuted }]}>Income</Text>
          <Text numeric style={[styles.flowStrong, { color: inflowInk }]} numberOfLines={1}>
            {isStealthMode ? `${currSymbol}••••` : `+${currSymbol}${formatMoney(activeInflow)}`}
          </Text>
        </View>
        <View style={[styles.flowBlock, { alignItems: 'flex-end' }]}>
          <Text style={[styles.flowLabel, { color: c.textMuted }]}>Expenses</Text>
          <Text numeric style={[styles.flowStrong, { color: outflowInk }]} numberOfLines={1}>
            {isStealthMode ? `${currSymbol}••••` : `-${currSymbol}${formatMoney(activeOutflow)}`}
          </Text>
        </View>
      </View>
    </>
  );
});
