/**
 * @file CashFlowPulseCard.tsx
 * @description Refined hero card synthesizing monthly inflows vs outflows, net surplus/deficit,
 * proportion bar, and savings retention velocity.
 */

import React from 'react';
import { StyleSheet, View, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText as Text } from '../ThemedText';
import { ThemeColors } from '../../constants/theme';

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
  const totalFlow = Math.max(1, activeInflow + currentMonthSpent);
  const inflowPct = Math.round((activeInflow / totalFlow) * 100);
  const outflowPct = 100 - inflowPct;

  return (
    <TouchableOpacity
      activeOpacity={0.86}
      onPress={onPress}
      style={[
        styles.heroCard,
        {
          backgroundColor: c.card,
          borderColor: c.border,
        },
      ]}
      accessibilityRole="button"
      accessibilityLabel="Monthly Cash Flow Pulse"
    >
      <View style={styles.cardHeader}>
        <View style={styles.headerLeft}>
          <View style={[styles.iconBox, { backgroundColor: statusColor + '1A' }]}>
            <Ionicons name="swap-horizontal-outline" size={18} color={statusColor} />
          </View>
          <View>
            <Text style={[styles.cardTag, { color: statusColor }]}>
              {isSurplus ? 'Net Surplus' : 'Net Deficit'}
            </Text>
            <Text style={[styles.cardTitle, { color: c.text }]}>Monthly Cash Flow</Text>
          </View>
        </View>
        <View style={[styles.savingsPill, { backgroundColor: statusColor + '16' }]}>
          <Ionicons
            name={isSurplus ? 'trending-up-outline' : 'trending-down-outline'}
            size={13}
            color={statusColor}
          />
          <Text style={[styles.savingsPillText, { color: statusColor }]}>
            {activeInflow > 0 ? `${savingsRate}% Saved` : 'No Income'}
          </Text>
        </View>
      </View>

      <View style={styles.balanceBlock}>
        <Text style={[styles.primaryVal, { color: statusColor }]}>
          {isSurplus ? '+' : ''}{formatAmt(netCashFlow)}
        </Text>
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
        {activeInflow > 0 && currentMonthSpent > 0 && <View style={{ width: 3, backgroundColor: c.card }} />}
        {currentMonthSpent > 0 && (
          <View style={[styles.ratioFill, { width: `${outflowPct}%`, backgroundColor: c.danger }]} />
        )}
      </View>

      {/* Hairline-divided Inflow / Outflow Footer */}
      <View style={[styles.flowFooter, { borderTopColor: c.border }]}>
        <View style={styles.flowItem}>
          <View style={styles.flowLabelRow}>
            <View style={[styles.dot, { backgroundColor: c.success }]} />
            <Text style={[styles.flowLabel, { color: c.textMuted }]}>Inflows</Text>
          </View>
          <Text style={[styles.flowValue, { color: c.text }]}>+{formatAmt(activeInflow)}</Text>
        </View>

        <View style={[styles.flowDivider, { backgroundColor: c.border }]} />

        <View style={styles.flowItem}>
          <View style={styles.flowLabelRow}>
            <View style={[styles.dot, { backgroundColor: c.danger }]} />
            <Text style={[styles.flowLabel, { color: c.textMuted }]}>Outflows</Text>
          </View>
          <Text style={[styles.flowValue, { color: c.text }]}>-{formatAmt(currentMonthSpent)}</Text>
        </View>
      </View>
    </TouchableOpacity>
  );
});

CashFlowPulseCard.displayName = 'CashFlowPulseCard';

const styles = StyleSheet.create({
  heroCard: {
    width: '100%',
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 20,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  cardTag: {
    fontSize: 10,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '800',
    marginTop: 1,
  },
  savingsPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    gap: 5,
  },
  savingsPillText: {
    fontSize: 11,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  balanceBlock: {
    marginBottom: 14,
  },
  primaryVal: {
    fontSize: 28,
    fontWeight: '900',
    letterSpacing: -0.8,
    fontVariant: ['tabular-nums'],
  },
  subText: {
    fontSize: 12,
    marginTop: 2,
    fontWeight: '500',
  },
  ratioTrack: {
    height: 6,
    borderRadius: 999,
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
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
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
    fontSize: 11,
    fontWeight: '600',
  },
  flowValue: {
    fontSize: 15,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  flowDivider: {
    width: StyleSheet.hairlineWidth,
    height: 28,
  },
});
