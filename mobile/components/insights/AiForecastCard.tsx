/**
 * @file AiForecastCard.tsx
 * @description Signature Forward Spending AI Forecast Card featuring accent-tinted
 * LinearGradient backdrop, rolling AnimatedCurrencyText, cubic SVG spline, and
 * honest radial calibration ring when under 28 days of logged history.
 */

import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, Line, LinearGradient as SvgLinearGradient, Path, Stop } from 'react-native-svg';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText as Text } from '../ThemedText';
import { AnimatedCurrencyText, PressScale } from '../ui';
import { ThemeColors, ensureColorContrast, radius, spacing } from '../../constants/theme';
import { MlForecastData, MlForecastStatus } from './types';

interface AiForecastCardProps {
  forecast: MlForecastData | null;
  status: MlForecastStatus;
  formatAmt: (val: number) => string;
  onPress: () => void;
  colors: ThemeColors;
}

const CAL_RING = 52;
const CAL_STROKE = 5;
const CAL_R = (CAL_RING - CAL_STROKE) / 2;
const CAL_C = 2 * Math.PI * CAL_R;

export const AiForecastCard: React.FC<AiForecastCardProps> = React.memo(({
  forecast,
  status,
  formatAmt,
  onPress,
  colors: c,
}) => {
  const chart = useMemo(() => {
    if (!forecast?.points?.length) return null;
    const width = 280;
    const height = 84;
    const baseline = 74;
    const amounts = forecast.points.map((p) => p.amount);
    const min = Math.min(...amounts);
    const max = Math.max(...amounts);
    const span = max - min || Math.max(max, 1);

    const coords = forecast.points.map((p, idx) => ({
      x: forecast.points.length === 1
        ? width / 2
        : 10 + (idx / (forecast.points.length - 1)) * (width - 20),
      y: baseline - ((p.amount - min) / span) * 52 - 6,
    }));

    let line = `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`;
    for (let i = 1; i < coords.length; i++) {
      const prev = coords[i - 1];
      const curr = coords[i];
      const cpX = (prev.x + curr.x) / 2;
      line += ` C ${cpX.toFixed(1)} ${prev.y.toFixed(1)}, ${cpX.toFixed(1)} ${curr.y.toFixed(1)}, ${curr.x.toFixed(1)} ${curr.y.toFixed(1)}`;
    }
    const area = `${line} L ${coords[coords.length - 1].x.toFixed(1)} ${baseline} L ${coords[0].x.toFixed(1)} ${baseline} Z`;

    return { coords, line, area, width, height, baseline };
  }, [forecast]);

  const primaryInk = ensureColorContrast(c.primary, c.cardTotalBg, 4.5);
  const highlightInk = ensureColorContrast(c.highlight, c.cardTotalBg, 4.5);
  const pct = Math.min(100, Math.round((status.daysRecorded / status.requiredDays) * 100));
  const calOffset = CAL_C * (1 - pct / 100);

  return (
    <PressScale
      haptic="light"
      scaleTo={0.98}
      onPress={onPress}
      style={styles.outer}
      accessibilityLabel="AI Forward Spending Forecast"
    >
      <LinearGradient
        colors={[c.cardTotalBg, c.card]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.heroCard}
      >
        <View style={styles.cardHeader}>
          <View style={styles.headerLeft}>
            <View style={[styles.iconChip, { backgroundColor: c.primary + '24' }]}>
              <Ionicons name="sparkles-outline" size={18} color={primaryInk} />
            </View>
            <View style={styles.flexOne}>
              <Text style={[styles.cardTag, { color: primaryInk }]}>
                {status.isCalibrated ? 'ML forecast · 7 days' : 'Calibrating model'}
              </Text>
              <Text display style={[styles.cardTitle, { color: c.text }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>
                Spend projection
              </Text>
            </View>
          </View>

          {status.isCalibrated ? (
            <View style={[styles.badgePill, { backgroundColor: c.highlight + '22' }]}>
              <Text style={[styles.badgeText, { color: highlightInk }]}>Time-series</Text>
            </View>
          ) : (
            <View style={styles.calRingWrap}>
              <Svg width={CAL_RING} height={CAL_RING} viewBox={`0 0 ${CAL_RING} ${CAL_RING}`}>
                <Circle
                  cx={CAL_RING / 2}
                  cy={CAL_RING / 2}
                  r={CAL_R}
                  stroke={c.trackBg}
                  strokeWidth={CAL_STROKE}
                  fill="none"
                />
                <Circle
                  cx={CAL_RING / 2}
                  cy={CAL_RING / 2}
                  r={CAL_R}
                  stroke={c.primary}
                  strokeWidth={CAL_STROKE}
                  strokeDasharray={`${CAL_C} ${CAL_C}`}
                  strokeDashoffset={calOffset}
                  strokeLinecap="round"
                  transform={`rotate(-90 ${CAL_RING / 2} ${CAL_RING / 2})`}
                  fill="none"
                />
              </Svg>
              <View style={styles.calCenter}>
                <Text numeric style={[styles.calPct, { color: primaryInk }]}>{pct}%</Text>
              </View>
            </View>
          )}
        </View>

        {status.isCalibrated && forecast ? (
          <View style={styles.calibratedBody}>
            <View style={styles.kpiRow}>
              <View>
                <AnimatedCurrencyText
                  display
                  value={forecast.total}
                  format={formatAmt}
                  style={[styles.primaryVal, { color: c.text }]}
                />
                <Text style={[styles.subText, { color: c.textMuted }]}>
                  Next {forecast.days} days
                  {forecast.days > 0 ? ` · ${formatAmt(forecast.total / forecast.days)}/day avg` : ''}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
            </View>

            {chart && (
              <View style={styles.chartWrap} accessibilityLabel="7-day spending forecast trajectory chart">
                <Svg width="100%" height={chart.height} viewBox={`-6 0 ${chart.width + 12} ${chart.height}`} preserveAspectRatio="none">
                  <Defs>
                    <SvgLinearGradient id="aiForecastGrad" x1="0" y1="0" x2="0" y2="1">
                      <Stop offset="0" stopColor={c.primary} stopOpacity="0.34" />
                      <Stop offset="1" stopColor={c.primary} stopOpacity="0.01" />
                    </SvgLinearGradient>
                  </Defs>
                  <Line x1={0} y1={chart.baseline * 0.5} x2={chart.width} y2={chart.baseline * 0.5} stroke={c.border} strokeDasharray="3,4" strokeWidth={1} />
                  <Line x1={0} y1={chart.baseline} x2={chart.width} y2={chart.baseline} stroke={c.border} strokeWidth={1} />
                  <Path d={chart.area} fill="url(#aiForecastGrad)" />
                  <Path d={chart.line} fill="none" stroke={c.primary} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
                  {chart.coords.map((pt, idx) => (
                    <Circle
                      key={`${forecast.points[idx]?.date || idx}`}
                      cx={pt.x}
                      cy={pt.y}
                      r={idx === 0 || idx === chart.coords.length - 1 ? 4 : 2.5}
                      fill={idx === chart.coords.length - 1 ? c.highlight : c.primary}
                      stroke={c.card}
                      strokeWidth={1.6}
                    />
                  ))}
                </Svg>
                <View style={styles.axisRow}>
                  <Text numeric style={[styles.axisText, { color: c.textMuted }]}>
                    {forecast.points[0]?.date?.slice(5) || 'Start'}
                  </Text>
                  <Text numeric style={[styles.axisText, { color: primaryInk }]}>
                    {forecast.points[forecast.points.length - 1]?.date?.slice(5) || 'End'}
                  </Text>
                </View>
              </View>
            )}
          </View>
        ) : (
          <View style={styles.calibratingBody}>
            <Text display numeric style={[styles.calibratingVal, { color: c.text }]}>
              {status.daysRecorded}{' '}
              <Text style={{ fontSize: 13.5, color: c.textMuted }}>
                / {status.requiredDays} days logged
              </Text>
            </Text>
            <View style={[styles.progressBarTrack, { backgroundColor: c.trackBg }]}>
              <View
                style={[
                  styles.progressBarFill,
                  {
                    width: `${Math.min(100, Math.max(6, (status.daysRecorded / status.requiredDays) * 100))}%`,
                  },
                ]}
              >
                <LinearGradient
                  colors={[c.primary, c.accent]}
                  start={{ x: 0, y: 0.5 }}
                  end={{ x: 1, y: 0.5 }}
                  style={StyleSheet.absoluteFill}
                />
              </View>
            </View>
            <Text style={[styles.calibratingDesc, { color: c.textMuted }]}>
              Needs 28 days of daily spending to compute seasonal lags without fabricated estimates.
            </Text>
          </View>
        )}
      </LinearGradient>
    </PressScale>
  );
});

AiForecastCard.displayName = 'AiForecastCard';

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
  badgePill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  calRingWrap: {
    width: CAL_RING,
    height: CAL_RING,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  calCenter: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  calPct: {
    fontSize: 11,
    fontWeight: '800',
  },
  calibratedBody: {
    gap: 10,
  },
  kpiRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  primaryVal: {
    fontSize: 34,
    letterSpacing: -1,
    lineHeight: 40,
  },
  subText: {
    fontSize: 12.5,
    marginTop: 2,
    fontWeight: '500',
  },
  chartWrap: {
    width: '100%',
    marginTop: 4,
  },
  axisRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  axisText: {
    fontSize: 11,
    fontWeight: '700',
  },
  calibratingBody: {
    gap: 10,
  },
  calibratingVal: {
    fontSize: 27,
    letterSpacing: -0.6,
    lineHeight: 33,
  },
  progressBarTrack: {
    height: 7,
    borderRadius: radius.pill,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    borderRadius: radius.pill,
    overflow: 'hidden',
  },
  calibratingDesc: {
    fontSize: 12,
    lineHeight: 17.5,
    fontWeight: '500',
  },
});
