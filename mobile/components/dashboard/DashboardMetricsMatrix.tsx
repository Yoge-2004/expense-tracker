import React, { memo, useState } from 'react';
import { View, TouchableOpacity, StyleSheet } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { ThemedText as Text } from '../ThemedText';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { ThemeColors } from '../../constants/theme';
import { AnimatedCard } from '../AnimatedCard';
import { StaggeredView } from '../StaggeredView';

export interface DashboardMetricsMatrixProps {
  colors: ThemeColors;
  theme: 'light' | 'dark';
  currSymbol: string;
  isStealthMode: boolean;
  isLargeScreen: boolean;
  matrixCardWidth?: number | string;
  monthlyNet: number;
  monthlyInflow: number;
  monthlyOutflow: number;
  allTimeNet: number;
  totalIncome: number;
  totalSpent: number;
  safeDailySpend: number;
  noSpendStreak: number;
  currentDay: number;
  daysInMonth: number;
  dailyBurn: number;
  monthEndForecast: number;
  highestCatName: string;
  highestCatAmt: number;
  monthlyTopCatName?: string;
  monthlyTopCatAmt?: number;
}

export const DashboardMetricsMatrix = memo(function DashboardMetricsMatrix({
  colors: c,
  theme,
  currSymbol,
  isStealthMode,
  monthlyNet,
  monthlyInflow,
  monthlyOutflow,
  allTimeNet,
  totalIncome,
  totalSpent,
  safeDailySpend,
  dailyBurn,
  highestCatName,
  highestCatAmt,
  monthlyTopCatName,
  monthlyTopCatAmt,
}: DashboardMetricsMatrixProps) {
  const [period, setPeriod] = useState<'month' | 'all'>('month');

  const isDark = theme === 'dark';
  const activeInflow = period === 'month' ? monthlyInflow : totalIncome;
  const activeOutflow = period === 'month' ? monthlyOutflow : totalSpent;
  const activeNet = period === 'month' ? monthlyNet : allTimeNet;
  const activeCatName =
    period === 'month'
      ? (monthlyTopCatName || highestCatName || 'Top Spend')
      : (highestCatName || 'Top Spend');
  const activeCatAmt = period === 'month' ? (monthlyTopCatAmt ?? highestCatAmt) : highestCatAmt;

  const isSurplus = activeNet >= 0;
  const rawTotalFlow = activeInflow + activeOutflow;
  const inflowShare =
    rawTotalFlow > 0 ? Math.min(100, Math.max(0, Math.round((activeInflow / rawTotalFlow) * 100))) : 0;
  const outflowShare = rawTotalFlow > 0 ? 100 - inflowShare : 0;
  const savingsRate = activeInflow > 0 ? Math.round((activeNet / activeInflow) * 100) : 0;
  const statusColor = isSurplus ? c.success : c.danger;

  const gradientColors: [string, string, string] = isDark
    ? [c.primary + '32', c.card, c.highlight + '22']
    : [c.primary + '1E', c.card, c.highlight + '16'];

  return (
    <StaggeredView delay={30} direction="up">
      <AnimatedCard
        style={[
          styles.heroCard,
          {
            backgroundColor: c.card,
            borderColor: c.borderAccent,
            shadowColor: isDark ? '#000' : c.primary,
            shadowOpacity: isDark ? 0.35 : 0.14,
          },
        ]}
        scaleTo={0.992}
      >
        <LinearGradient
          colors={gradientColors}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          pointerEvents="none"
          style={StyleSheet.absoluteFill}
        />

        {/* Top Row: Eyebrow + Sleek Period Pill */}
        <View style={styles.topRow}>
          <View style={styles.eyebrowWrap}>
            <View style={[styles.liveDot, { backgroundColor: statusColor }]} />
            <Text style={[styles.eyebrow, { color: c.textMuted }]}>
              {period === 'month' ? 'THIS MONTH · NET' : 'ALL-TIME · NET'}
            </Text>
          </View>

          <View
            style={[
              styles.periodSwitch,
              {
                backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.06)',
                borderColor: c.border,
              },
            ]}
          >
            <TouchableOpacity
              onPress={() => { if (period !== 'month') { Haptics.selectionAsync().catch(() => {}); setPeriod('month'); } }}
              activeOpacity={0.8}
              style={[
                styles.periodPill,
                period === 'month' && { backgroundColor: c.primary },
              ]}
            >
              <Text
                style={[
                  styles.periodText,
                  { color: period === 'month' ? c.onPrimary : c.textMuted },
                ]}
              >
                Month
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => { if (period !== 'all') { Haptics.selectionAsync().catch(() => {}); setPeriod('all'); } }}
              activeOpacity={0.8}
              style={[
                styles.periodPill,
                period === 'all' && { backgroundColor: c.primary },
              ]}
            >
              <Text
                style={[
                  styles.periodText,
                  { color: period === 'all' ? c.onPrimary : c.textMuted },
                ]}
              >
                All
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Centerpiece Hero Balance */}
        <View style={styles.balanceRow}>
          <Text
            style={[styles.heroAmount, { color: c.text }]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.68}
          >
            {isStealthMode
              ? `${currSymbol}••••••`
              : `${isSurplus ? '+' : '-'}${currSymbol}${Math.abs(Math.round(activeNet)).toLocaleString('en-IN')}`}
          </Text>

          <View
            style={[
              styles.trendChip,
              {
                backgroundColor: statusColor + '1F',
                borderColor: statusColor + '42',
              },
            ]}
          >
            <Ionicons
              name={isSurplus ? 'trending-up' : 'trending-down'}
              size={13}
              color={statusColor}
            />
            <Text style={[styles.trendText, { color: statusColor }]}>
              {isStealthMode
                ? (isSurplus ? 'Surplus' : 'Deficit')
                : activeInflow > 0
                  ? `${isSurplus ? '+' : ''}${savingsRate}%`
                  : (isSurplus ? 'Surplus' : 'Deficit')}
            </Text>
          </View>
        </View>

        {/* Unified Split Inflow / Outflow Glass Strip */}
        <View
          style={[
            styles.flowStrip,
            {
              backgroundColor: isDark ? 'rgba(255,255,255,0.045)' : 'rgba(15,23,42,0.035)',
              borderColor: c.border,
            },
          ]}
        >
          <View style={styles.flowHalf}>
            <View style={[styles.flowIconWrap, { backgroundColor: c.success + '1E' }]}>
              <Ionicons name="arrow-down" size={14} color={c.success} />
            </View>
            <View style={styles.flowTextCol}>
              <Text style={[styles.flowLabel, { color: c.textMuted }]}>Inflow</Text>
              <Text
                style={[styles.flowVal, { color: c.success }]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.8}
              >
                {isStealthMode
                  ? `${currSymbol}••••`
                  : `+${currSymbol}${Math.round(activeInflow).toLocaleString('en-IN')}`}
              </Text>
            </View>
          </View>

          <View style={[styles.flowDivider, { backgroundColor: c.border }]} />

          <View style={styles.flowHalf}>
            <View style={[styles.flowIconWrap, { backgroundColor: c.danger + '1E' }]}>
              <Ionicons name="arrow-up" size={14} color={c.danger} />
            </View>
            <View style={styles.flowTextCol}>
              <Text style={[styles.flowLabel, { color: c.textMuted }]}>Outflow</Text>
              <Text
                style={[styles.flowVal, { color: c.danger }]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.8}
              >
                {isStealthMode
                  ? `${currSymbol}••••`
                  : `-${currSymbol}${Math.round(activeOutflow).toLocaleString('en-IN')}`}
              </Text>
            </View>
          </View>
        </View>

        {/* Razor-Thin Ratio Bar */}
        <View style={styles.ratioBlock}>
          <View style={[styles.ratioTrack, { backgroundColor: c.fillSubtle }]}>
            {rawTotalFlow > 0 && (
              <>
                <View style={{ width: `${inflowShare}%`, height: '100%', backgroundColor: c.success }} />
                <View style={{ width: `${outflowShare}%`, height: '100%', backgroundColor: c.danger }} />
              </>
            )}
          </View>
          <View style={styles.ratioMeta}>
            <Text style={[styles.ratioCaption, { color: c.textMuted }]}>
              {inflowShare}% In · {outflowShare}% Out
            </Text>
          </View>
        </View>

        {/* Airy Borderless 3-Column Stat Footer */}
        <View style={[styles.statFooter, { borderTopColor: c.border }]}>
          <View style={styles.statCell}>
            <Text style={[styles.statLabel, { color: c.textMuted }]} numberOfLines={1}>
              SAFE / DAY
            </Text>
            <Text
              style={[styles.statVal, { color: safeDailySpend > 0 ? c.success : c.danger }]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.8}
            >
              {isStealthMode
                ? `${currSymbol}••••`
                : `${currSymbol}${Math.round(safeDailySpend).toLocaleString('en-IN')}`}
            </Text>
          </View>

          <View style={[styles.statSep, { backgroundColor: c.border }]} />

          <View style={styles.statCell}>
            <Text style={[styles.statLabel, { color: c.textMuted }]} numberOfLines={1}>
              BURN / DAY
            </Text>
            <Text
              style={[styles.statVal, { color: c.text }]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.8}
            >
              {isStealthMode
                ? `${currSymbol}••••`
                : `${currSymbol}${Math.round(dailyBurn).toLocaleString('en-IN')}`}
            </Text>
          </View>

          <View style={[styles.statSep, { backgroundColor: c.border }]} />

          <View style={styles.statCell}>
            <Text style={[styles.statLabel, { color: c.textMuted }]} numberOfLines={1}>
              {(activeCatName && activeCatName.toLowerCase() !== 'none'
                ? activeCatName
                : 'TOP SPEND'
              ).toUpperCase()}
            </Text>
            <Text
              style={[styles.statVal, { color: c.text }]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.8}
            >
              {isStealthMode
                ? `${currSymbol}••••`
                : `${currSymbol}${Math.round(activeCatAmt).toLocaleString('en-IN')}`}
            </Text>
          </View>
        </View>
      </AnimatedCard>
    </StaggeredView>
  );
});

const styles = StyleSheet.create({
  heroCard: {
    borderRadius: 28,
    borderWidth: 1,
    padding: 20,
    marginBottom: 16,
    overflow: 'hidden',
    shadowOffset: { width: 0, height: 14 },
    shadowRadius: 26,
    elevation: 10,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  eyebrowWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  liveDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  eyebrow: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 1.2,
  },
  periodSwitch: {
    flexDirection: 'row',
    borderRadius: 999,
    borderWidth: 1,
    padding: 2,
  },
  periodPill: {
    paddingHorizontal: 11,
    paddingVertical: 4,
    borderRadius: 999,
  },
  periodText: {
    fontSize: 11,
    fontWeight: '700',
  },
  balanceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 16,
  },
  heroAmount: {
    fontSize: 38,
    fontWeight: '800',
    letterSpacing: -1.2,
    fontVariant: ['tabular-nums'],
    flex: 1,
  },
  trendChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    flexShrink: 0,
  },
  trendText: {
    fontSize: 11.5,
    fontWeight: '800',
  },
  flowStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 18,
    borderWidth: 1,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  flowHalf: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minWidth: 0,
  },
  flowIconWrap: {
    width: 30,
    height: 30,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  flowTextCol: {
    flex: 1,
    minWidth: 0,
  },
  flowLabel: {
    fontSize: 10.5,
    fontWeight: '600',
    marginBottom: 1,
  },
  flowVal: {
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: -0.3,
    fontVariant: ['tabular-nums'],
  },
  flowDivider: {
    width: 1,
    height: 28,
    marginHorizontal: 12,
  },
  ratioBlock: {
    marginTop: 12,
    marginBottom: 14,
  },
  ratioTrack: {
    height: 5,
    borderRadius: 999,
    overflow: 'hidden',
    flexDirection: 'row',
  },
  ratioMeta: {
    marginTop: 5,
    alignItems: 'flex-end',
  },
  ratioCaption: {
    fontSize: 10,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  statFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    borderTopWidth: 1,
    paddingTop: 14,
  },
  statCell: {
    flex: 1,
    alignItems: 'center',
    minWidth: 0,
    paddingHorizontal: 4,
  },
  statSep: {
    width: 1,
    height: 24,
  },
  statLabel: {
    fontSize: 9.5,
    fontWeight: '700',
    letterSpacing: 0.7,
    marginBottom: 3,
  },
  statVal: {
    fontSize: 14.5,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
});
