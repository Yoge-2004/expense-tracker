/**
 * @file CashFlowPulseCard.tsx
 * @description Signature single-accent hero card for monthly inflows vs outflows,
 * status-reactive LinearGradient glow, rolling AnimatedCurrencyText, and SVG savings ring.
 */

import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle } from 'react-native-svg';
import { ThemedText as Text } from '../ThemedText';
import { AnimatedCurrencyText, PressScale } from '../ui';
import { ThemeColors, ensureColorContrast, radius, spacing } from '../../constants/theme';

interface CashFlowPulseCardProps {
  activeInflow: number;
  currentMonthSpent: number;
  netCashFlow: number;
  savingsRate: number;
  formatAmt: (val: number) => string;
  onPress: () => void;
  colors: ThemeColors;
}

const RING_SIZE = 54;
const RING_STROKE = 5;
const RING_RADIUS = (RING_SIZE - RING_STROKE) / 2;
const RING_CIRC = 2 * Math.PI * RING_RADIUS;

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

const styles = StyleSheet.create({
  outer: {
    width: '100%',
    borderRadius: radius.xl,
  },
  heroCard: {
    width: '100%',
    borderRadius: radius.xl,
    padding: spacing.lg,
    overflow: 'hidden',
  },
  flexOne: {
    flex: 1,
    minWidth: 0,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.md,
    gap: 10,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    minWidth: 0,
  },
  iconChip: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTag: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  cardTitle: {
    fontSize: 19,
    letterSpacing: -0.3,
    lineHeight: 24,
  },
  ringWrap: {
    width: RING_SIZE,
    height: RING_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  ringCenter: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringPct: {
    fontSize: 11.5,
    fontWeight: '800',
  },
  balanceBlock: {
    marginBottom: 14,
  },
  primaryVal: {
    fontSize: 36,
    letterSpacing: -1.1,
    lineHeight: 42,
  },
  subText: {
    fontSize: 12.5,
    marginTop: 2,
    fontWeight: '500',
  },
  ratioTrack: {
    height: 7,
    borderRadius: radius.pill,
    flexDirection: 'row',
    overflow: 'hidden',
    marginBottom: 14,
  },
  ratioFill: {
    height: '100%',
  },
  flowFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 11,
    paddingHorizontal: 10,
    borderRadius: radius.lg,
  },
  flowItem: {
    flex: 1,
    alignItems: 'center',
    gap: 3,
  },
  flowLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  flowLabel: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  flowValue: {
    fontSize: 15,
    fontWeight: '700',
  },
  flowDivider: {
    width: StyleSheet.hairlineWidth,
    height: 28,
  },
});
