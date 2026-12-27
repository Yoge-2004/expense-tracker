/**
 * @file InsightAlertBanner.tsx
 * @description Priority AI alert banner using PressScale and single-accent tonal surfaces.
 */

import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText as Text } from '../primitives/ThemedText';
import { PressScale } from '../ui';
import { ThemeColors, ensureColorContrast, radius } from '../../constants/theme';
import { BurnoutCandidate, MlAnomalyData } from './metrics/types';

interface InsightAlertBannerProps {
  anomaly: MlAnomalyData | null;
  burnout: BurnoutCandidate | null;
  formatAmt: (val: number) => string;
  onPressAnomaly: () => void;
  onPressBurnout: () => void;
  colors: ThemeColors;
  alertType?: 'anomaly' | 'burnout' | 'all';
  mlUnavailable?: boolean;
}

export const InsightAlertBanner: React.FC<InsightAlertBannerProps> = React.memo(({
  anomaly,
  burnout,
  formatAmt,
  onPressAnomaly,
  onPressBurnout,
  colors: c,
  alertType = 'all',
  mlUnavailable = false,
}) => {
  if (alertType !== 'burnout' && anomaly && anomaly.count > 0) {
    const outlierDesc = anomaly.topOutlier?.desc || 'Irregular outflow';
    const outlierAmt = anomaly.topOutlier ? formatAmt(anomaly.topOutlier.amount) : '';
    const dangerInk = ensureColorContrast(c.danger, c.cardCountBg, 4.5);

    return (
      <PressScale
        haptic="light"
        scaleTo={0.98}
        onPress={onPressAnomaly}
        style={[styles.banner, { backgroundColor: c.cardCountBg }]}
        accessibilityLabel="Isolation Forest Anomaly Alert"
      >
        <View style={[styles.iconBox, { backgroundColor: c.danger + '22' }]}>
          <Ionicons name="warning-outline" size={18} color={dangerInk} />
        </View>
        <View style={styles.textCol}>
          <View style={styles.titleRow}>
            <Text style={[styles.title, { color: dangerInk }]}>
              Unusual spend detected
            </Text>
            <View style={[styles.badge, { backgroundColor: c.danger + '26' }]}>
              <Text numeric style={[styles.badgeText, { color: dangerInk }]}>
                {anomaly.count} flagged
              </Text>
            </View>
          </View>
          <Text style={[styles.desc, { color: c.text }]} numberOfLines={2}>
            Largest outlier: {outlierDesc} ({outlierAmt}). Tap to review.
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={17} color={dangerInk} />
      </PressScale>
    );
  }

  if (alertType !== 'anomaly' && burnout && burnout.daysRemainingUntilDepletion <= 7) {
    const warnInk = ensureColorContrast(c.warning, c.cardTotalBg, 4.5);
    return (
      <PressScale
        haptic="light"
        scaleTo={0.98}
        onPress={onPressBurnout}
        style={[styles.banner, { backgroundColor: c.cardTotalBg }]}
        accessibilityLabel="Budget Cap Depletion Warning"
      >
        <View style={[styles.iconBox, { backgroundColor: c.warning + '22' }]}>
          <Ionicons name="flame-outline" size={18} color={warnInk} />
        </View>
        <View style={styles.textCol}>
          <View style={styles.titleRow}>
            <Text style={[styles.title, { color: warnInk }]}>
              Budget cap warning
            </Text>
            <View style={[styles.badge, { backgroundColor: c.warning + '26' }]}>
              <Text numeric style={[styles.badgeText, { color: warnInk }]}>
                {burnout.daysRemainingUntilDepletion}d left
              </Text>
            </View>
          </View>
          <Text style={[styles.desc, { color: c.text }]} numberOfLines={2}>
            {`"${burnout.categoryName}" cap will deplete in ${burnout.daysRemainingUntilDepletion} days (${formatAmt(burnout.dailyCategoryRate)}/day).`}
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={17} color={warnInk} />
      </PressScale>
    );
  }

  if (alertType === 'burnout') {
    return null;
  }

  if (mlUnavailable) {
    return (
      <View style={[styles.nominalBadge, { backgroundColor: c.card }]}>
        <View style={[styles.statusDot, { backgroundColor: c.textMuted }]} />
        <Text style={[styles.nominalText, { color: c.textMuted }]}>
          Anomaly check unavailable · ML offline
        </Text>
      </View>
    );
  }

  return (
    <View style={[styles.nominalBadge, { backgroundColor: c.card }]}>
      <View style={[styles.statusDot, { backgroundColor: c.success }]} />
      <Text style={[styles.nominalText, { color: c.textMuted }]}>
        AI guard active ·{' '}
        <Text style={{ color: ensureColorContrast(c.success, c.card, 4.5), fontWeight: '700' }}>
          Nominal
        </Text>
      </Text>
    </View>
  );
});

InsightAlertBanner.displayName = 'InsightAlertBanner';

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 18,
    padding: 14,
    marginBottom: 4,
    gap: 12,
  },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textCol: {
    flex: 1,
    gap: 3,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  title: {
    fontSize: 13.5,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radius.pill,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  desc: {
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '500',
  },
  nominalBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: radius.pill,
    gap: 8,
    alignSelf: 'flex-start',
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  nominalText: {
    fontSize: 12,
    fontWeight: '600',
  },
});
