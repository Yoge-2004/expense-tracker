/**
 * @file MetricsHeroCard.tsx
 * @description Signature lit tonal Hero card with Month|All spring toggle,
 * rolling currency balance, live SVG cash-flow sparkline, and Income/Expense split bar.
 */

import React, { memo, useEffect, useState } from 'react';
import { LayoutChangeEvent, Pressable, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, Defs, LinearGradient as SvgGradient, Path, Stop } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { ThemedText as Text } from '../ThemedText';
import { ThemeColors, hitSlop } from '../../constants/theme';
import { AnimatedCurrencyText } from '../ui';
import { SparklineGeometry, metricsMatrixStyles as styles } from './dashboardMetricsStyles';

export interface MetricsHeroCardProps {
  colors: ThemeColors;
  isLight: boolean;
  currSymbol: string;
  isStealthMode: boolean;
  period: 'month' | 'all';
  onChangePeriod: (next: 'month' | 'all') => void;
  activeNet: number;
  activeInflow: number;
  activeOutflow: number;
  isSurplus: boolean;
  rawTotalFlow: number;
  inflowPct: number;
  outflowPct: number;
  savingsRate: number;
  statusBase: string;
  statusBg: string;
  statusInk: string;
  inflowInk: string;
  outflowInk: string;
  primaryHeroInk: string;
  sparkData: SparklineGeometry | null;
  formatMoney: (value: number) => string;
}

/** Hero net-balance card with animated period switcher and SVG cash-flow sparkline. */
export const MetricsHeroCard = memo(function MetricsHeroCard({
  colors: c,
  isLight,
  currSymbol,
  isStealthMode,
  period,
  onChangePeriod,
  activeNet,
  activeInflow,
  activeOutflow,
  isSurplus,
  rawTotalFlow,
  inflowPct,
  outflowPct,
  savingsRate,
  statusBase,
  statusBg,
  statusInk,
  inflowInk,
  outflowInk,
  primaryHeroInk,
  sparkData,
  formatMoney,
}: MetricsHeroCardProps) {
  const [toggleW, setToggleW] = useState(0);
  const reduced = useReducedMotion();
  const thumbX = useSharedValue(0);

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

  return (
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
                    onChangePeriod(opt);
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
            format={(v) => `${v >= 0 ? '+' : '-'}${currSymbol}${formatMoney(v)}`}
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
    </View>
  );
});
