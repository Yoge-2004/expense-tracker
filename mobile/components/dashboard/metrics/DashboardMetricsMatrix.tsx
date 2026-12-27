import React, { memo, useMemo, useState } from 'react';
import { View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText as Text } from '../../primitives/ThemedText';
import { ThemeColors, ensureColorContrast, radius } from '../../../constants/theme';
import { StaggeredView } from '../../primitives/StaggeredView';
import { CategoryIcon, PressScale } from '../../ui';
import { MetricsHeroCard } from './MetricsHeroCard';
import { DashboardBentoRow } from './DashboardBentoRow';
import {
  buildSmoothSparkPaths,
  metricsMatrixStyles as styles,
} from './dashboardMetricsStyles';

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
  /** Optional real cumulative net curve (month). */
  dailyTrendPoints?: number[];
  /** Optional real cumulative net curve (all-time). */
  allTimeTrendPoints?: number[];
  /** Optional real last-7-days spend bars (oldest -> newest). */
  recentDailySpends?: number[];
  /** Optional handler when user taps Top spend to filter Activity. */
  onPressTopCategory?: (categoryName: string) => void;
  /** Optional handler when user taps Safe/day or Daily burn to view Analytics. */
  onPressAnalytics?: () => void;
}

/**
 * Signature Overview hero & interactive bento matrix:
 * - Lit tonal Hero card (`MetricsHeroCard`) with sliding Month | All toggle, live SVG cash-flow sparkline, and Income/Expense split bar.
 * - Tappable Safe/day (SVG radial headroom ring) & Daily burn (7-day mini spark bars).
 * - Tappable Top spend card with multi-color CategoryIcon, % share badge, and proportional fill bar.
 */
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
  dailyTrendPoints,
  allTimeTrendPoints,
  recentDailySpends,
  onPressTopCategory,
  onPressAnalytics,
}: DashboardMetricsMatrixProps) {
  const [period, setPeriod] = useState<'month' | 'all'>('month');
  const [showInsights, setShowInsights] = useState(false);
  const { width: screenWidth } = useWindowDimensions();
  const isCompact = screenWidth < 380;

  const isLight = theme === 'light';
  const activeInflow = period === 'month' ? monthlyInflow : totalIncome;
  const activeOutflow = period === 'month' ? monthlyOutflow : totalSpent;
  const activeNet = period === 'month' ? monthlyNet : allTimeNet;
  const activeCatName =
    period === 'month'
      ? (monthlyTopCatName && monthlyTopCatName.toLowerCase() !== 'none' ? monthlyTopCatName : highestCatName)
      : highestCatName;
  const hasRealTopCat = Boolean(activeCatName && activeCatName.toLowerCase() !== 'none');
  const resolvedTopName = hasRealTopCat ? activeCatName : 'No spending yet';
  const activeCatAmt = period === 'month' ? (monthlyTopCatAmt ?? highestCatAmt) : highestCatAmt;
  const topCatSharePct =
    activeOutflow > 0 && activeCatAmt > 0
      ? Math.min(100, Math.max(1, Math.round((activeCatAmt / activeOutflow) * 100)))
      : 0;

  const isSurplus = activeNet >= 0;
  const rawTotalFlow = activeInflow + activeOutflow;
  const inflowPct =
    rawTotalFlow > 0 ? Math.min(100, Math.max(0, Math.round((activeInflow / rawTotalFlow) * 100))) : 0;
  const outflowPct = rawTotalFlow > 0 ? 100 - inflowPct : 0;
  const savingsRate = activeInflow > 0 ? Math.round((activeNet / activeInflow) * 100) : 0;

  const warningInk = ensureColorContrast(c.warning, c.card, 4.5);
  const metricInInk = ensureColorContrast(c.success, c.card, 4.5);
  const metricOutInk = ensureColorContrast(c.danger, c.card, 4.5);
  const statusBase = isSurplus ? c.success : c.danger;
  const statusBg = isSurplus ? c.success + '22' : c.danger + '22';
  const statusInk = ensureColorContrast(statusBase, c.cardTotalBg, 4.8);
  const inflowInk = ensureColorContrast(c.success, c.cardTotalBg, 4.8);
  const outflowInk = ensureColorContrast(c.danger, c.cardTotalBg, 4.8);
  const primaryHeroInk = ensureColorContrast(c.primary, c.cardTotalBg, 4.6);

  const safeInk =
    safeDailySpend <= 0
      ? metricOutInk
      : dailyBurn > 0 && safeDailySpend < dailyBurn * 0.5
        ? warningInk
        : metricInInk;

  const headroomTotal = Math.max(1, Math.max(0, safeDailySpend) + Math.max(0, dailyBurn));
  const headroomRatio = safeDailySpend <= 0 ? 0.08 : Math.min(1, Math.max(0.12, safeDailySpend / headroomTotal));
  const ringR = 16;
  const ringCirc = 2 * Math.PI * ringR;
  const ringDashOffset = ringCirc * (1 - headroomRatio);

  const bars = useMemo(() => {
    const raw = recentDailySpends && recentDailySpends.length > 0 ? recentDailySpends.slice(-7) : [];
    if (raw.length === 0) return [];
    const maxV = Math.max(...raw, 1);
    return raw.map((val, i) => ({
      pct: val <= 0 ? 0.14 : Math.max(0.22, val / maxV),
      isToday: i === raw.length - 1,
    }));
  }, [recentDailySpends]);

  const sparkData = useMemo(() => {
    const source = period === 'month' ? dailyTrendPoints : allTimeTrendPoints;
    if (!source || source.length < 2 || isStealthMode) return null;
    return buildSmoothSparkPaths(source, 300, 44, 7);
  }, [period, dailyTrendPoints, allTimeTrendPoints, isStealthMode]);

  const money = (value: number) => Math.round(Math.abs(value)).toLocaleString('en-IN');

  return (
    <StaggeredView delay={20} direction="up">
      <View style={styles.wrap}>
        <MetricsHeroCard
          colors={c} isLight={isLight} currSymbol={currSymbol} isStealthMode={isStealthMode}
          period={period} onChangePeriod={setPeriod} activeNet={activeNet}
          activeInflow={activeInflow} activeOutflow={activeOutflow} isSurplus={isSurplus}
          rawTotalFlow={rawTotalFlow} inflowPct={inflowPct} outflowPct={outflowPct}
          savingsRate={savingsRate} statusBase={statusBase} statusBg={statusBg} statusInk={statusInk}
          inflowInk={inflowInk} outflowInk={outflowInk} primaryHeroInk={primaryHeroInk}
          sparkData={sparkData} formatMoney={money}
        />

        <PressScale
          onPress={() => setShowInsights((prev) => !prev)}
          haptic="light" scaleTo={0.985}
          accessibilityRole="button"
          accessibilityLabel={showInsights ? 'Hide insights' : 'See insights'}
          style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 8 }}
        >
          <Text style={{ fontSize: 13, fontWeight: '600', color: primaryHeroInk }}>
            {showInsights ? 'Hide insights' : 'See insights'}
          </Text>
          <Ionicons name={showInsights ? 'chevron-up' : 'chevron-down'} size={15} color={primaryHeroInk} />
        </PressScale>

        {showInsights && (<>
        <DashboardBentoRow
          colors={c} currSymbol={currSymbol} isStealthMode={isStealthMode} isCompact={isCompact}
          safeDailySpend={safeDailySpend} dailyBurn={dailyBurn} safeInk={safeInk} metricOutInk={metricOutInk}
          ringR={ringR} ringCirc={ringCirc} ringDashOffset={ringDashOffset} bars={bars}
          formatMoney={money} onPressAnalytics={onPressAnalytics}
        />

        <PressScale
          onPress={() => {
            if (hasRealTopCat && onPressTopCategory) onPressTopCategory(resolvedTopName);
          }}
          disabled={!hasRealTopCat || !onPressTopCategory}
          haptic="light"
          scaleTo={0.985}
          style={[
            styles.topCatStrip,
            { backgroundColor: c.card, borderWidth: 1, borderColor: c.border },
          ]}
          accessibilityLabel={`Top spend ${resolvedTopName} ${money(activeCatAmt)}`}
        >
          <View style={styles.topCatRow}>
            <CategoryIcon
              colors={c}
              name={hasRealTopCat ? resolvedTopName : 'General'}
              size="sm"
              shape="squircle"
            />
            <View style={styles.topCatMeta}>
              <Text style={[styles.topCatLabel, { color: c.textMuted }]}>Top spend</Text>
              <Text style={[styles.topCatName, { color: c.text }]} numberOfLines={1}>
                {resolvedTopName}
              </Text>
            </View>
            <View style={styles.topCatRight}>
              <Text numeric style={[styles.topCatAmount, { color: c.text }]}>
                {isStealthMode ? `${currSymbol}•••` : `${currSymbol}${money(activeCatAmt)}`}
              </Text>
              {!isStealthMode && topCatSharePct > 0 && (
                <Text numeric style={[styles.topCatPct, { color: primaryHeroInk }]}>
                  {topCatSharePct}% of spend
                </Text>
              )}
            </View>
            {hasRealTopCat && onPressTopCategory && (
              <Ionicons name="chevron-forward" size={16} color={c.textMuted} />
            )}
          </View>
          {!isStealthMode && topCatSharePct > 0 && (
            <View style={[styles.topShareTrack, { backgroundColor: c.trackBg }]}>
              <View
                style={{
                  width: `${topCatSharePct}%`,
                  height: '100%',
                  backgroundColor: c.primary,
                  borderRadius: radius.pill,
                }}
              />
            </View>
          )}
        </PressScale>
        </>)}
      </View>
    </StaggeredView>
  );
});
