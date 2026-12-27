/**
 * @file SubscriptionsKpiCards.tsx
 * @description Tonal Material 3 recurring cash-flow summary:
 * Hero net free flow statement on tonal surface + borderless 3-column breakdown.
 */

import React, { memo } from 'react';
import { View, StyleSheet } from 'react-native';
import { ThemedText as Text } from '../primitives/ThemedText';
import { NumberTicker } from '../primitives/NumberTicker';
import { ThemeColors, ensureColorContrast, radius, spacing } from '../../constants/theme';
import { StaggeredView } from '../primitives/StaggeredView';

export interface SubscriptionsKpiCardsProps {
  monthlyIncomeTotal: number;
  monthlyExpenseTotal: number;
  monthlySavingsTotal: number;
  netRecurringFlow: number;
  currSym: string;
  isStealthMode: boolean;
  colors: ThemeColors;
}

export const SubscriptionsKpiCards = memo(function SubscriptionsKpiCards({
  monthlyIncomeTotal,
  monthlyExpenseTotal,
  monthlySavingsTotal,
  netRecurringFlow,
  currSym,
  isStealthMode,
  colors: c,
}: SubscriptionsKpiCardsProps) {
  const isNetPositive = netRecurringFlow >= 0;
  const inflowInk = ensureColorContrast(c.success, c.card, 4.8);
  const netInk = ensureColorContrast(isNetPositive ? c.success : c.danger, c.cardTotalBg, 4.8);
  const warnInk = ensureColorContrast(c.warning, c.card, 4.8);
  const outflowInk = ensureColorContrast(c.danger, c.card, 4.8);

  return (
    <StaggeredView delay={40} direction="up">
      <View style={styles.wrap}>
        <View style={[styles.heroCard, { backgroundColor: c.cardTotalBg }]}>
          <Text style={[styles.label, { color: c.textMuted }]}>Monthly free flow</Text>
          <NumberTicker
            value={Math.abs(netRecurringFlow)}
            isStealth={isStealthMode}
            prefix={(isNetPositive ? '+' : '-') + currSym}
            decimals={0}
            style={[styles.heroValue, { color: netInk }]}
          />
          <Text style={[styles.subNote, { color: c.textMuted }]}>
            {isNetPositive
              ? 'Left after recurring bills and savings deposits'
              : 'Recurring bills and deposits exceed scheduled income'}
          </Text>
        </View>

        <View style={[styles.strip, { backgroundColor: c.card }]}>
          <View style={styles.cell}>
            <Text style={[styles.cellLabel, { color: c.textMuted }]}>Income</Text>
            <NumberTicker
              value={monthlyIncomeTotal}
              isStealth={isStealthMode}
              prefix={'+' + currSym}
              decimals={0}
              style={[styles.cellValue, { color: inflowInk }]}
            />
          </View>
          <View style={[styles.sep, { backgroundColor: c.border }]} />
          <View style={styles.cell}>
            <Text style={[styles.cellLabel, { color: c.textMuted }]}>Bills</Text>
            <NumberTicker
              value={monthlyExpenseTotal}
              isStealth={isStealthMode}
              prefix={monthlyExpenseTotal > 0 ? '-' + currSym : currSym}
              decimals={0}
              style={[styles.cellValue, { color: monthlyExpenseTotal > 0 ? outflowInk : c.text }]}
            />
          </View>
          <View style={[styles.sep, { backgroundColor: c.border }]} />
          <View style={styles.cell}>
            <Text style={[styles.cellLabel, { color: c.textMuted }]}>Savings</Text>
            <NumberTicker
              value={monthlySavingsTotal}
              isStealth={isStealthMode}
              prefix={currSym}
              decimals={0}
              style={[styles.cellValue, { color: warnInk }]}
            />
          </View>
        </View>
      </View>
    </StaggeredView>
  );
});

SubscriptionsKpiCards.displayName = 'SubscriptionsKpiCards';

const styles = StyleSheet.create({
  wrap: {
    marginBottom: spacing.lg,
    gap: 12,
  },
  heroCard: {
    borderRadius: radius.xl,
    paddingHorizontal: 20,
    paddingVertical: 18,
  },
  label: {
    fontSize: 13,
    fontWeight: '500',
    marginBottom: 4,
  },
  heroValue: {
    fontSize: 38,
    lineHeight: 44,
    fontWeight: '600',
    letterSpacing: -1.0,
    fontVariant: ['tabular-nums'],
    fontFamily: 'Fraunces_600SemiBold',
  },
  subNote: {
    fontSize: 12.5,
    marginTop: 6,
  },
  strip: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radius.lg,
    paddingVertical: 15,
    paddingHorizontal: spacing.sm,
  },
  cell: {
    flex: 1,
    alignItems: 'center',
    gap: 4,
  },
  sep: {
    width: StyleSheet.hairlineWidth,
    height: 28,
  },
  cellLabel: {
    fontSize: 12,
    fontWeight: '500',
  },
  cellValue: {
    fontSize: 15.5,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
});
