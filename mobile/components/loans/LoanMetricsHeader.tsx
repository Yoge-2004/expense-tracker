/**
 * @file LoanMetricsHeader.tsx
 * @description Signature single-accent hero summary card for Peer Loans (Net Position +
 * proportional balance bar + rolling AnimatedCurrencyText) above the 2-up Bento tiles.
 */

import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { ThemedText as Text } from '../primitives/ThemedText';
import { AnimatedCurrencyText } from '../ui';
import { ThemeColors, ensureColorContrast, radius } from '../../constants/theme';
import { LoanMetrics } from '../../types/domain';

interface LoanMetricsHeaderProps {
  loanMetrics: LoanMetrics | null;
  loansCount: number;
  currSymbol: string;
  isStealthMode: boolean;
  colors: ThemeColors;
}

export const LoanMetricsHeader: React.FC<LoanMetricsHeaderProps> = React.memo(({
  loanMetrics,
  loansCount,
  currSymbol,
  isStealthMode,
  colors: c,
}) => {
  const formatAmount = (val: number, prefix: string = '') => {
    const n = Number(val || 0);
    const effectivePrefix = n === 0 ? '' : prefix;
    if (isStealthMode) return `${effectivePrefix}${currSymbol}••••••`;
    return `${effectivePrefix}${currSymbol}${n.toLocaleString('en-IN', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    })}`;
  };

  const lentPending = loanMetrics?.lentPending ?? 0;
  const borrowedPending = loanMetrics?.borrowedPending ?? 0;
  const netPosition = loanMetrics?.netBalance ?? (lentPending - borrowedPending);
  const isNoData = loanMetrics == null && loansCount === 0;
  const totalExposure = Math.max(1, lentPending + borrowedPending);
  const lentPct = isNoData ? 0 : Math.round((lentPending / totalExposure) * 100);
  const borrowedPct = isNoData ? 0 : 100 - lentPct;

  const successInk = ensureColorContrast(c.success, c.card, 4.5);
  const dangerInk = ensureColorContrast(c.danger, c.card, 4.5);
  const netInk = isNoData
    ? c.textMuted
    : ensureColorContrast(netPosition >= 0 ? c.success : c.danger, c.cardTotalBg, 4.5);

  return (
    <View style={styles.wrap}>
      {/* Hero Net Position Card */}
      <LinearGradient
        colors={[c.cardTotalBg, c.card]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.heroCard}
      >
        <View style={styles.heroTop}>
          <View style={styles.flexOne}>
            <Text style={[styles.heroLabel, { color: c.textMuted }]}>
              Net peer position
            </Text>
            {isNoData ? (
              <Text display style={[styles.heroVal, { color: c.textMuted }]}>--</Text>
            ) : (
              <AnimatedCurrencyText
                display
                value={netPosition}
                format={(val) =>
                  formatAmount(Math.abs(val), val >= 0 ? '+' : '-')
                }
                style={[styles.heroVal, { color: netInk }]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.78}
              />
            )}
          </View>
          <View style={[styles.countPill, { backgroundColor: c.card }]}>
            <Text numeric style={[styles.countText, { color: c.textMuted }]}>
              {isNoData
                ? '0 active'
                : `${loanMetrics?.pendingCount ?? 0} pending · ${loanMetrics?.settledCount ?? 0} settled`}
            </Text>
          </View>
        </View>

        <View style={[styles.balanceTrack, { backgroundColor: c.trackBg }]}>
          {lentPending > 0 && (
            <View style={[styles.balanceFill, { width: `${lentPct}%`, backgroundColor: c.success }]} />
          )}
          {lentPending > 0 && borrowedPending > 0 && (
            <View style={{ width: 3, backgroundColor: c.card }} />
          )}
          {borrowedPending > 0 && (
            <View style={[styles.balanceFill, { width: `${borrowedPct}%`, backgroundColor: c.danger }]} />
          )}
        </View>
      </LinearGradient>

      {/* 2-up Bento Tiles */}
      <View style={styles.topRow}>
        <View style={[styles.tile, { backgroundColor: c.card }]}>
          <View style={styles.tileHead}>
            <Text style={[styles.label, { color: c.textMuted }]}>Owed to you</Text>
            <View style={[styles.tileIcon, { backgroundColor: c.success + '20' }]}>
              <Ionicons name="arrow-down-outline" size={14} color={successInk} />
            </View>
          </View>
          <Text display numeric style={[styles.value, { color: successInk }]} numberOfLines={1}>
            {isNoData ? '--' : formatAmount(lentPending, '+')}
          </Text>
          <Text numeric style={[styles.sub, { color: c.textMuted }]}>
            {isNoData ? 'No loans yet' : `${formatAmount(loanMetrics?.totalLent ?? 0)} lent total`}
          </Text>
        </View>

        <View style={[styles.tile, { backgroundColor: c.card }]}>
          <View style={styles.tileHead}>
            <Text style={[styles.label, { color: c.textMuted }]}>You owe</Text>
            <View style={[styles.tileIcon, { backgroundColor: c.danger + '20' }]}>
              <Ionicons name="arrow-up-outline" size={14} color={dangerInk} />
            </View>
          </View>
          <Text display numeric style={[styles.value, { color: dangerInk }]} numberOfLines={1}>
            {isNoData ? '--' : formatAmount(borrowedPending, '-')}
          </Text>
          <Text numeric style={[styles.sub, { color: c.textMuted }]}>
            {isNoData ? 'No debts yet' : `${formatAmount(loanMetrics?.totalBorrowed ?? 0)} borrowed`}
          </Text>
        </View>
      </View>
    </View>
  );
});

LoanMetricsHeader.displayName = 'LoanMetricsHeader';

const styles = StyleSheet.create({
  wrap: {
    gap: 10,
    marginBottom: 14,
  },
  flexOne: {
    flex: 1,
    minWidth: 0,
  },
  heroCard: {
    borderRadius: radius.xl,
    padding: 16,
    gap: 12,
  },
  heroTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  heroLabel: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  heroVal: {
    fontSize: 30,
    lineHeight: 36,
    letterSpacing: -0.8,
    marginTop: 2,
  },
  countPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.pill,
  },
  countText: {
    fontSize: 11,
    fontWeight: '600',
  },
  balanceTrack: {
    height: 7,
    borderRadius: radius.pill,
    flexDirection: 'row',
    overflow: 'hidden',
  },
  balanceFill: {
    height: '100%',
  },
  topRow: {
    flexDirection: 'row',
    gap: 10,
  },
  tile: {
    flex: 1,
    borderRadius: radius.lg,
    paddingHorizontal: 14,
    paddingVertical: 13,
    gap: 4,
  },
  tileHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  tileIcon: {
    width: 26,
    height: 26,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontSize: 12,
    fontWeight: '500',
  },
  value: {
    fontSize: 22,
    lineHeight: 28,
    letterSpacing: -0.5,
  },
  sub: {
    fontSize: 11.5,
    fontWeight: '500',
  },
});
