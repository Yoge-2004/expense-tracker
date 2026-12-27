/**
 * @file CashFlowPulseCard.tsx
 * @description Signature single-accent hero card for monthly inflows vs outflows,
 * status-reactive LinearGradient glow, rolling AnimatedCurrencyText, and SVG savings ring.
 */

import React from 'react';
import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle } from 'react-native-svg';
import { ThemedText as Text } from '../primitives/ThemedText';
import { AnimatedCurrencyText, PressScale } from '../ui';
import { ThemeColors, ensureColorContrast } from '../../constants/theme';
import {
  RING_CIRC,
  RING_RADIUS,
  RING_SIZE,
  RING_STROKE,
  cashFlowPulseStyles as styles,
} from './cashFlowPulseStyles';

interface CashFlowPulseCardProps {
  activeInflow: number;
  currentMonthSpent: number;
  netCashFlow: number;
  savingsRate: number;
  formatAmt: (val: number) => string;
  onPress: () => void;
  colors: ThemeColors;
}

export const CashFlowPulseCard: React.FC<CashFlowPulseCardProps> = React.memo(({
  activeInflow,
  currentMonthSpent,
  netCashFlow,
  savingsRate,
  formatAmt,
  onPress,
  colors: c,
}) => {
  const isSurplus = netCashFlow >= 0;
  const statusColor = isSurplus ? c.success : c.danger;
  const statusInk = ensureColorContrast(statusColor, c.cardTotalBg, 4.5);
  const totalFlow = Math.max(1, activeInflow + currentMonthSpent);
  const inflowPct = Math.round((activeInflow / totalFlow) * 100);
  const outflowPct = 100 - inflowPct;
  const clampedRate = Math.max(0, Math.min(100, activeInflow > 0 ? savingsRate : 0));
  const dashOffset = RING_CIRC * (1 - clampedRate / 100);

  return (
    <PressScale
      haptic="light"
      scaleTo={0.98}
      onPress={onPress}
      accessibilityLabel="Monthly Cash Flow Pulse"
      style={styles.outer}
    >
      <LinearGradient
        colors={[c.cardTotalBg, c.card]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.heroCard}
      >
        <View style={styles.cardHeader}>
          <View style={styles.headerLeft}>
            <View style={[styles.iconChip, { backgroundColor: statusColor + '22' }]}>
              <Ionicons
                name={isSurplus ? 'trending-up-outline' : 'trending-down-outline'}
                size={18}
                color={statusInk}
              />
            </View>
            <View style={styles.flexOne}>
              <Text style={[styles.cardTag, { color: statusInk }]}>
                {isSurplus ? 'Net surplus' : 'Net deficit'}
              </Text>
              <Text display style={[styles.cardTitle, { color: c.text }]}>
                Monthly cash flow
              </Text>
            </View>
          </View>

          <View style={styles.ringWrap}>
            <Svg width={RING_SIZE} height={RING_SIZE} viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}>
              <Circle
                cx={RING_SIZE / 2}
                cy={RING_SIZE / 2}
                r={RING_RADIUS}
                stroke={c.trackBg}
                strokeWidth={RING_STROKE}
                fill="none"
              />
              <Circle
                cx={RING_SIZE / 2}
                cy={RING_SIZE / 2}
                r={RING_RADIUS}
                stroke={statusColor}
                strokeWidth={RING_STROKE}
                strokeDasharray={`${RING_CIRC} ${RING_CIRC}`}
                strokeDashoffset={dashOffset}
                strokeLinecap="round"
                transform={`rotate(-90 ${RING_SIZE / 2} ${RING_SIZE / 2})`}
                fill="none"
              />
            </Svg>
            <View style={styles.ringCenter}>
              <Text numeric style={[styles.ringPct, { color: statusInk }]}>
                {activeInflow > 0 ? `${clampedRate}%` : '--'}
              </Text>
            </View>
          </View>
        </View>

        <View style={styles.balanceBlock}>
          <AnimatedCurrencyText
            display
            value={netCashFlow}
            format={(val) => `${val >= 0 ? '+' : ''}${formatAmt(val)}`}
            style={[styles.primaryVal, { color: statusInk }]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.78}
          />
          <Text style={[styles.subText, { color: c.textMuted }]}>
            {activeInflow > 0
              ? `${savingsRate}% of monthly inflow retained`
              : 'Log income entries to track savings retention'}
          </Text>
        </View>

        {/* Proportional Flow Bar */}
        <View style={[styles.ratioTrack, { backgroundColor: c.trackBg }]}>
          {activeInflow > 0 && (
            <View style={[styles.ratioFill, { width: `${inflowPct}%`, backgroundColor: c.success }]} />
          )}
          {activeInflow > 0 && currentMonthSpent > 0 && (
            <View style={{ width: 3, backgroundColor: c.card }} />
          )}
          {currentMonthSpent > 0 && (
            <View style={[styles.ratioFill, { width: `${outflowPct}%`, backgroundColor: c.danger }]} />
          )}
        </View>

        {/* Inflow / Outflow Bento Footer */}
        <View style={[styles.flowFooter, { backgroundColor: c.card + 'B8' }]}>
          <View style={styles.flowItem}>
            <View style={styles.flowLabelRow}>
              <View style={[styles.dot, { backgroundColor: c.success }]} />
              <Text style={[styles.flowLabel, { color: c.textMuted }]}>Inflows</Text>
            </View>
            <Text numeric style={[styles.flowValue, { color: c.text }]}>
              +{formatAmt(activeInflow)}
            </Text>
          </View>

          <View style={[styles.flowDivider, { backgroundColor: c.border }]} />

          <View style={styles.flowItem}>
            <View style={styles.flowLabelRow}>
              <View style={[styles.dot, { backgroundColor: c.danger }]} />
              <Text style={[styles.flowLabel, { color: c.textMuted }]}>Outflows</Text>
            </View>
            <Text numeric style={[styles.flowValue, { color: c.text }]}>
              -{formatAmt(currentMonthSpent)}
            </Text>
          </View>
        </View>
      </LinearGradient>
    </PressScale>
  );
});

CashFlowPulseCard.displayName = 'CashFlowPulseCard';
