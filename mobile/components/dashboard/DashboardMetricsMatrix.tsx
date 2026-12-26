import React, { memo, useEffect, useMemo, useState } from 'react';
import { LayoutChangeEvent, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, Defs, LinearGradient as SvgGradient, Path, Stop } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText as Text } from '../ThemedText';
import * as Haptics from 'expo-haptics';
import { ThemeColors, ensureColorContrast, hitSlop, radius, spacing } from '../../constants/theme';
import { StaggeredView } from '../StaggeredView';
import { AnimatedCurrencyText, CategoryIcon, PressScale } from '../ui';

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

function buildSmoothSparkPaths(points: number[], width: number, height: number, padY = 6) {
  if (points.length < 2) return null;
  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = max - min || 1;
  const usableH = height - padY * 2;
  const stepX = width / (points.length - 1);

  const coords = points.map((v, i) => ({
    x: i * stepX,
    y: padY + usableH - ((v - min) / span) * usableH,
  }));

  let line = `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`;
  for (let i = 1; i < coords.length; i++) {
    const prev = coords[i - 1];
    const curr = coords[i];
    const midX = (prev.x + curr.x) / 2;
    line += ` C ${midX.toFixed(1)} ${prev.y.toFixed(1)}, ${midX.toFixed(1)} ${curr.y.toFixed(1)}, ${curr.x.toFixed(1)} ${curr.y.toFixed(1)}`;
  }
  const area = `${line} L ${coords[coords.length - 1].x.toFixed(1)} ${height} L ${coords[0].x.toFixed(1)} ${height} Z`;
  return { line, area, last: coords[coords.length - 1] };
}

/**
 * Signature Overview hero & interactive bento matrix:
 * - Lit tonal Hero card with status-reactive RadialGradient corner glow, rolling Fraunces balance,
 *   sliding UI-thread Month | All toggle, live SVG cash-flow sparkline, and Income/Expense split bar.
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
  const [toggleW, setToggleW] = useState(0);
  const { width: screenWidth } = useWindowDimensions();
  const isCompact = screenWidth < 380;
  const reduced = useReducedMotion();
  const thumbX = useSharedValue(0);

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

  // Radial headroom ratio for Safe / day gauge
  const headroomTotal = Math.max(1, Math.max(0, safeDailySpend) + Math.max(0, dailyBurn));
  const headroomRatio = safeDailySpend <= 0 ? 0.08 : Math.min(1, Math.max(0.12, safeDailySpend / headroomTotal));
  const ringR = 16;
  const ringCirc = 2 * Math.PI * ringR;
  const ringDashOffset = ringCirc * (1 - headroomRatio);

  // Real 7-day spark bars for Daily burn
  const bars = useMemo(() => {
    const raw = (recentDailySpends && recentDailySpends.length > 0)
      ? recentDailySpends.slice(-7)
      : [];
    if (raw.length === 0) return [];
    const maxV = Math.max(...raw, 1);
    return raw.map((val, i) => ({
      pct: val <= 0 ? 0.14 : Math.max(0.22, val / maxV),
      isToday: i === raw.length - 1,
    }));
  }, [recentDailySpends]);

  // Real hero cash-flow trajectory sparkline
  const sparkData = useMemo(() => {
    const source = period === 'month' ? dailyTrendPoints : allTimeTrendPoints;
    if (!source || source.length < 2 || isStealthMode) return null;
    return buildSmoothSparkPaths(source, 300, 44, 7);
  }, [period, dailyTrendPoints, allTimeTrendPoints, isStealthMode]);

  const halfToggleW = toggleW > 0 ? (toggleW - 4) / 2 : 0;
  useEffect(() => {
    if (halfToggleW <= 0) return;
    const target = period === 'month' ? 0 : halfToggleW;
    if (reduced) thumbX.set(target);
    else thumbX.set(withSpring(target, { duration: 260, dampingRatio: 0.85 }));
  }, [period, halfToggleW, reduced, thumbX]);

  const thumbStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: thumbX.get() }],
  }));

  const onToggleLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 0 && Math.abs(w - toggleW) > 1) setToggleW(w);
  };

  const money = (value: number) => Math.round(Math.abs(value)).toLocaleString('en-IN');

  return (
    <StaggeredView delay={20} direction="up">
      <View style={styles.wrap}>
        {/* Lit Signature Hero Card */}
        <View
          style={[
            styles.heroCard,
            {
              backgroundColor: c.cardTotalBg,
              borderWidth: 1,
              borderColor: c.cardTotalBorder,
              shadowColor: c.primary,
              shadowOffset: { width: 0, height: 10 },
              shadowOpacity: isLight ? 0.14 : 0.24,
              shadowRadius: 20,
              elevation: isLight ? 4 : 6,
            },
          ]}
        >
          <LinearGradient
            colors={[
              statusBase + (isLight ? '30' : '44'),
              'transparent',
              c.primary + (isLight ? '1E' : '2E'),
            ]}
            locations={[0, 0.52, 1]}
            start={{ x: 0.95, y: 0.05 }}
            end={{ x: 0.05, y: 0.95 }}
            pointerEvents="none"
            style={StyleSheet.absoluteFill}
          />
          <LinearGradient
            colors={[c.text + (isLight ? '40' : '22'), 'transparent']}
            start={{ x: 0, y: 0 }}
            end={{ x: 0.8, y: 0.25 }}
            pointerEvents="none"
            style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 2 }}
          />

          <View style={styles.topRow}>
            <Text style={[styles.caption, { color: c.textMuted }]}>
              {period === 'month' ? 'Net this month' : 'All-time net'}
            </Text>

            <View
              onLayout={onToggleLayout}
              style={[styles.periodPill, { backgroundColor: c.card + '99' }]}
            >
              {halfToggleW > 0 && (
                <Animated.View
                  pointerEvents="none"
                  style={[
                    styles.periodThumb,
                    { width: halfToggleW, backgroundColor: c.card },
                    thumbStyle,
                  ]}
                />
              )}
              {(['month', 'all'] as const).map((opt) => {
                const active = period === opt;
                return (
                  <Pressable
                    key={opt}
                    hitSlop={hitSlop.sm}
                    onPress={() => {
                      if (period !== opt) {
                        Haptics.selectionAsync().catch(() => {});
                        setPeriod(opt);
                      }
                    }}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    style={styles.periodOption}
                  >
                    <Text
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.82}
                      style={[
                        styles.periodText,
                        { color: active ? primaryHeroInk : c.textMuted, fontWeight: active ? '700' : '500' },
                      ]}
                    >
                      {opt === 'month' ? 'Month' : 'All'}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={styles.heroRow}>
            {isStealthMode ? (
              <Text display numeric style={[styles.heroValue, { color: c.text }]} numberOfLines={1}>
                {`${currSymbol}••••••`}
              </Text>
            ) : (
              <AnimatedCurrencyText
                value={activeNet}
                display
                style={[styles.heroValue, { color: c.text }]}
                adjustsFontSizeToFit
                minimumFontScale={0.62}
                format={(v) => `${v >= 0 ? '+' : '-'}${currSymbol}${money(v)}`}
              />
            )}

            <View style={[styles.statusTag, { backgroundColor: statusBg }]}>
              <Ionicons
                name={isSurplus ? 'trending-up' : 'trending-down'}
                size={13}
                color={statusInk}
              />
              <Text numeric style={[styles.statusText, { color: statusInk }]}>
                {isStealthMode || activeInflow <= 0 || Math.abs(savingsRate) > 200
                  ? (isSurplus ? 'Surplus' : 'Deficit')
                  : `${isSurplus ? '+' : ''}${savingsRate}%`}
              </Text>
            </View>
          </View>

          {/* Real Cashflow Trajectory Sparkline */}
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

          {/* Proportional Income vs Expense split bar */}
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
                {isStealthMode ? `${currSymbol}••••` : `+${currSymbol}${money(activeInflow)}`}
              </Text>
            </View>
            <View style={[styles.flowBlock, { alignItems: 'flex-end' }]}>
              <Text style={[styles.flowLabel, { color: c.textMuted }]}>Expenses</Text>
              <Text numeric style={[styles.flowStrong, { color: outflowInk }]} numberOfLines={1}>
                {isStealthMode ? `${currSymbol}••••` : `-${currSymbol}${money(activeOutflow)}`}
              </Text>
            </View>
          </View>
        </View>

        {/* Interactive Data-Rich 2-up Bento Row */}
        <View style={styles.bentoRow}>
          <PressScale
            onPress={onPressAnalytics}
            disabled={!onPressAnalytics}
            haptic="light"
            scaleTo={0.97}
            style={[
              styles.bentoCard,
              {
                backgroundColor: c.card,
                borderWidth: 1,
                borderColor: c.border,
                borderTopColor: safeInk + '40',
              },
            ]}
            accessibilityLabel={`Safe daily spend ${money(safeDailySpend)}. Open analytics`}
          >
            <View style={[styles.bentoContent, isCompact && styles.bentoContentCompact]}>
              <View style={styles.bentoMeta}>
                <Text style={[styles.metricLabel, { color: c.textMuted }]} numberOfLines={1}>
                  Safe / day
                </Text>
                <Text
                  numeric
                  adjustsFontSizeToFit
                  minimumFontScale={0.72}
                  style={[styles.metricVal, { color: safeInk }]}
                  numberOfLines={1}
                >
                  {isStealthMode ? `${currSymbol}•••` : `${currSymbol}${money(safeDailySpend)}`}
                </Text>
                <Text style={[styles.metricHint, { color: c.textMuted }]} numberOfLines={1}>
                  {safeDailySpend <= 0 ? 'Over pace' : 'Daily cushion'}
                </Text>
              </View>

              <View style={styles.ringWrap}>
                <Svg width={42} height={42} viewBox="0 0 42 42">
                  <Circle
                    cx={21}
                    cy={21}
                    r={ringR}
                    stroke={c.trackBg}
                    strokeWidth={4}
                    fill="none"
                  />
                  <Circle
                    cx={21}
                    cy={21}
                    r={ringR}
                    stroke={safeInk}
                    strokeWidth={4}
                    strokeDasharray={ringCirc}
                    strokeDashoffset={ringDashOffset}
                    strokeLinecap="round"
                    rotation={-90}
                    origin="21, 21"
                    fill="none"
                  />
                </Svg>
                <Ionicons
                  name="shield-checkmark-outline"
                  size={13}
                  color={safeInk}
                  style={styles.ringIcon}
                />
              </View>
            </View>
          </PressScale>

          <PressScale
            onPress={onPressAnalytics}
            disabled={!onPressAnalytics}
            haptic="light"
            scaleTo={0.97}
            style={[
              styles.bentoCard,
              {
                backgroundColor: c.card,
                borderWidth: 1,
                borderColor: c.border,
                borderTopColor: c.primary + '44',
              },
            ]}
            accessibilityLabel={`Daily burn ${money(dailyBurn)}. Open analytics`}
          >
            <View style={[styles.bentoContent, isCompact && styles.bentoContentCompact]}>
              <View style={styles.bentoMeta}>
                <Text style={[styles.metricLabel, { color: c.textMuted }]} numberOfLines={1}>
                  Daily burn
                </Text>
                <Text
                  numeric
                  adjustsFontSizeToFit
                  minimumFontScale={0.72}
                  style={[styles.metricVal, { color: c.text }]}
                  numberOfLines={1}
                >
                  {isStealthMode ? `${currSymbol}•••` : `${currSymbol}${money(dailyBurn)}`}
                </Text>
                <Text style={[styles.metricHint, { color: c.textMuted }]} numberOfLines={1}>
                  7-day rhythm
                </Text>
              </View>

              {bars.length > 0 ? (
                <View style={styles.sparkBars}>
                  {bars.map((b, i) => (
                    <View
                      key={i}
                      style={[
                        styles.sparkBar,
                        {
                          height: Math.round(6 + b.pct * 24),
                          backgroundColor: b.isToday ? metricOutInk : c.primary + '55',
                        },
                      ]}
                    />
                  ))}
                </View>
              ) : (
                <View style={[styles.fallbackIcon, { backgroundColor: c.danger + '1A' }]}>
                  <Ionicons name="flame-outline" size={16} color={metricOutInk} />
                </View>
              )}
            </View>
          </PressScale>
        </View>

        {/* Interactive Top Category Share Card */}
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
      </View>
    </StaggeredView>
  );
});

const styles = StyleSheet.create({
  wrap: {
    marginBottom: spacing.xl,
    gap: 10,
  },
  heroCard: {
    borderRadius: 26,
    paddingHorizontal: 18,
    paddingVertical: 17,
    overflow: 'hidden',
    position: 'relative',
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  caption: {
    fontSize: 13,
    fontWeight: '500',
  },
  periodPill: {
    flexDirection: 'row',
    borderRadius: radius.pill,
    padding: 2,
    position: 'relative',
    minWidth: 152,
  },
  periodThumb: {
    position: 'absolute',
    top: 2,
    bottom: 2,
    left: 2,
    borderRadius: radius.pill,
  },
  periodOption: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.pill,
  },
  periodText: {
    fontSize: 12,
  },
  heroRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    marginBottom: 8,
  },
  heroValue: {
    fontSize: 42,
    letterSpacing: -1.2,
    lineHeight: 48,
    flex: 1,
  },
  statusTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.pill,
    flexShrink: 0,
  },
  statusText: {
    fontSize: 12,
    fontWeight: '700',
  },
  sparkWrap: {
    marginBottom: 10,
  },
  track: {
    height: 6,
    borderRadius: radius.pill,
    overflow: 'hidden',
    flexDirection: 'row',
    marginBottom: 11,
  },
  flowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  flowBlock: {
    flex: 1,
    gap: 1,
  },
  flowLabel: {
    fontSize: 11.5,
    fontWeight: '500',
  },
  flowStrong: {
    fontSize: 15,
    fontWeight: '700',
  },
  bentoRow: {
    flexDirection: 'row',
    gap: 10,
  },
  bentoCard: {
    flex: 1,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  bentoContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  bentoContentCompact: {
    flexDirection: 'column',
    alignItems: 'flex-start',
    gap: 10,
  },
  bentoMeta: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  metricLabel: {
    fontSize: 12,
    fontWeight: '500',
  },
  metricVal: {
    fontSize: 19,
    fontWeight: '700',
    letterSpacing: -0.4,
  },
  metricHint: {
    fontSize: 10.5,
    fontWeight: '500',
  },
  ringWrap: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    position: 'relative',
  },
  ringIcon: {
    position: 'absolute',
  },
  sparkBars: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 3,
    height: 32,
    flexShrink: 0,
  },
  sparkBar: {
    width: 4.5,
    borderRadius: 3,
  },
  fallbackIcon: {
    width: 34,
    height: 34,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topCatStrip: {
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 10,
  },
  topCatRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  topCatMeta: {
    flex: 1,
    minWidth: 0,
  },
  topCatLabel: {
    fontSize: 11,
    fontWeight: '500',
  },
  topCatName: {
    fontSize: 14,
    fontWeight: '700',
  },
  topCatRight: {
    alignItems: 'flex-end',
  },
  topCatAmount: {
    fontSize: 14.5,
    fontWeight: '700',
  },
  topCatPct: {
    fontSize: 11,
    fontWeight: '600',
  },
  topShareTrack: {
    height: 4,
    borderRadius: radius.pill,
    overflow: 'hidden',
  },
});
