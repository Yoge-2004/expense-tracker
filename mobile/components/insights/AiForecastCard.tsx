/**
 * @file AiForecastCard.tsx
 * @description Refined Forward Spending AI Forecast Card featuring smooth cubic SVG area spline
 * and honest zero-fabrication calibration progress state.
 */

import React, { useMemo } from 'react';
import { StyleSheet, View, TouchableOpacity } from 'react-native';
import Svg, { Circle, Defs, Line, LinearGradient, Path, Stop } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText as Text } from '../ThemedText';
import { ThemeColors } from '../../constants/theme';
import { MlForecastData, MlForecastStatus } from './types';

interface AiForecastCardProps {
  forecast: MlForecastData | null;
  status: MlForecastStatus;
  formatAmt: (val: number) => string;
  onPress: () => void;
  colors: ThemeColors;
}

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
      accessibilityLabel="AI Forward Spending Forecast"
    >
      <View style={styles.cardHeader}>
        <View style={styles.headerLeft}>
          <View style={[styles.iconBox, { backgroundColor: c.primary + '1A' }]}>
            <Ionicons name="sparkles-outline" size={18} color={c.primary} />
          </View>
          <View>
            <Text style={[styles.cardTag, { color: c.primary }]}>
              {status.isCalibrated ? 'ML Forecast · 7-Day Horizon' : 'Model Calibrating'}
            </Text>
            <Text style={[styles.cardTitle, { color: c.text }]}>Forward Spend Projection</Text>
          </View>
        </View>
        <View style={[styles.modelBadge, { backgroundColor: c.highlight + '18' }]}>
          <Text style={[styles.modelBadgeText, { color: c.highlight }]}>
            {status.isCalibrated ? 'Time-Series' : `${Math.min(100, Math.round((status.daysRecorded / status.requiredDays) * 100))}%`}
          </Text>
        </View>
      </View>

      {status.isCalibrated && forecast ? (
        <View style={styles.calibratedBody}>
          <View style={styles.kpiRow}>
            <View>
              <Text style={[styles.primaryVal, { color: c.text }]}>
                {formatAmt(forecast.total)}
              </Text>
              <Text style={[styles.subText, { color: c.textMuted }]}>
                Next {forecast.days} days
                {forecast.days > 0 ? ` · ${formatAmt(forecast.total / forecast.days)}/day avg` : ''}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
          </View>

          {chart && (
            <View style={styles.chartWrap} accessibilityLabel="7-day spending forecast trajectory chart">
              <Svg width="100%" height={chart.height} viewBox={`0 0 ${chart.width} ${chart.height}`} preserveAspectRatio="none">
                <Defs>
                  <LinearGradient id="aiForecastGrad" x1="0" y1="0" x2="0" y2="1">
                    <Stop offset="0" stopColor={c.primary} stopOpacity="0.32" />
                    <Stop offset="1" stopColor={c.primary} stopOpacity="0.01" />
                  </LinearGradient>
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
                    r={idx === 0 || idx === chart.coords.length - 1 ? 3.8 : 2.5}
                    fill={idx === chart.coords.length - 1 ? c.highlight : c.primary}
                    stroke={c.card}
                    strokeWidth={1.5}
                  />
                ))}
              </Svg>
              <View style={styles.axisRow}>
                <Text style={[styles.axisText, { color: c.textMuted }]}>
                  {forecast.points[0]?.date?.slice(5) || 'Start'}
                </Text>
                <Text style={[styles.axisText, { color: c.primary }]}>
                  {forecast.points[forecast.points.length - 1]?.date?.slice(5) || 'End'}
                </Text>
              </View>
            </View>
          )}
        </View>
      ) : (
        <View style={styles.calibratingBody}>
          <Text style={[styles.calibratingVal, { color: c.text }]}>
            {status.daysRecorded}{' '}
            <Text style={{ fontSize: 13, fontWeight: '600', color: c.textMuted }}>
              / {status.requiredDays} days logged
            </Text>
          </Text>
          <View style={[styles.progressBarTrack, { backgroundColor: c.trackBg }]}>
            <View
              style={[
                styles.progressBarFill,
                {
                  backgroundColor: c.primary,
                  width: `${Math.min(100, Math.max(6, (status.daysRecorded / status.requiredDays) * 100))}%`,
                },
              ]}
            />
          </View>
          <Text style={[styles.calibratingDesc, { color: c.textMuted }]}>
            Needs 28 days of daily spending to compute seasonal lags without fabricated estimates.
          </Text>
        </View>
      )}
    </TouchableOpacity>
  );
});

AiForecastCard.displayName = 'AiForecastCard';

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
    gap: 8,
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
  calibratedBody: {
    gap: 10,
  },
  kpiRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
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
  modelBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  modelBadgeText: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.3,
    fontVariant: ['tabular-nums'],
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
    fontVariant: ['tabular-nums'],
  },
  calibratingBody: {
    gap: 10,
  },
  calibratingVal: {
    fontSize: 20,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  progressBarTrack: {
    height: 7,
    borderRadius: 999,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    borderRadius: 999,
  },
  calibratingDesc: {
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '500',
  },
});
