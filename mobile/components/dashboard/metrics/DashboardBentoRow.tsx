/** Secondary KPI bento cards (daily pace sparkline and budget health ring) for DashboardMetricsMatrix. */
import React from 'react';
import { View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText as Text } from '../../primitives/ThemedText';
import { ThemeColors } from '../../../constants/theme';
import { PressScale } from '../../ui';
import { metricsMatrixStyles as styles } from './dashboardMetricsStyles';

interface SparkBar {
  pct: number;
  isToday: boolean;
}

interface DashboardBentoRowProps {
  colors: ThemeColors;
  currSymbol: string;
  isStealthMode: boolean;
  isCompact: boolean;
  safeDailySpend: number;
  dailyBurn: number;
  safeInk: string;
  metricOutInk: string;
  ringR: number;
  ringCirc: number;
  ringDashOffset: number;
  bars: SparkBar[];
  formatMoney: (value: number) => string;
  onPressAnalytics?: () => void;
}

export const DashboardBentoRow: React.FC<DashboardBentoRowProps> = ({
  colors: c,
  currSymbol,
  isStealthMode,
  isCompact,
  safeDailySpend,
  dailyBurn,
  safeInk,
  metricOutInk,
  ringR,
  ringCirc,
  ringDashOffset,
  bars,
  formatMoney,
  onPressAnalytics,
}) => (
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
      accessibilityLabel={`Safe daily spend ${formatMoney(safeDailySpend)}. Open analytics`}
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
            {isStealthMode ? `${currSymbol}•••` : `${currSymbol}${formatMoney(safeDailySpend)}`}
          </Text>
          <Text style={[styles.metricHint, { color: c.textMuted }]} numberOfLines={1}>
            {safeDailySpend <= 0 ? 'Over pace' : 'Daily cushion'}
          </Text>
        </View>

        <View style={styles.ringWrap}>
          <Svg width={42} height={42} viewBox="0 0 42 42">
            <Circle cx={21} cy={21} r={ringR} stroke={c.trackBg} strokeWidth={4} fill="none" />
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
          <Ionicons name="shield-checkmark-outline" size={13} color={safeInk} style={styles.ringIcon} />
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
      accessibilityLabel={`Daily burn ${formatMoney(dailyBurn)}. Open analytics`}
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
            {isStealthMode ? `${currSymbol}•••` : `${currSymbol}${formatMoney(dailyBurn)}`}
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
);
