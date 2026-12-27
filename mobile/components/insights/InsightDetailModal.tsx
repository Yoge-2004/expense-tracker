/**
 * @file InsightDetailModal.tsx
 * @description Standardized bottom-sheet presenting deep-dive financial intelligence
 * and recommendations using AnimatedSheetModal, ModalHeader, and layered accent surfaces.
 */

import React from 'react';
import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ThemedText as Text } from '../primitives/ThemedText';
import { AnimatedSheetModal, AppButton, ModalHeader } from '../ui';
import { ThemeColors, ensureColorContrast, radius } from '../../constants/theme';
import { DetailedInsightModalData } from './metrics/types';

interface InsightDetailModalProps {
  insight: DetailedInsightModalData | null;
  onClose: () => void;
  colors: ThemeColors;
}

export const InsightDetailModal: React.FC<InsightDetailModalProps> = React.memo(({
  insight,
  onClose,
  colors: c,
}) => {
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();

  if (!insight) return null;

  const toneInk = ensureColorContrast(insight.color, c.cardTotalBg, 4.5);

  return (
    <AnimatedSheetModal
      visible={!!insight}
      onClose={onClose}
      handleColor={c.borderAccent}
      sheetStyle={[
        styles.sheet,
        {
          backgroundColor: c.card,
          maxHeight: Math.round(windowHeight * 0.80),
          paddingBottom: Math.max(20, insets.bottom + 12),
        },
      ]}
    >
      <ModalHeader
        colors={c}
        title={insight.title}
        icon={insight.icon}
        onClose={onClose}
        closeLabel="Close insight details"
      />

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
        <LinearGradient
          colors={[c.cardTotalBg, c.cardHover]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.headlineCard}
        >
          <View style={[styles.badgeIcon, { backgroundColor: insight.color + '24' }]}>
            <Ionicons name={insight.icon} size={20} color={toneInk} />
          </View>
          <Text display style={[styles.modalHeadline, { color: c.text }]}>
            {insight.headline}
          </Text>
        </LinearGradient>

        {/* Metrics Breakdown */}
        <View style={[styles.metricsTable, { backgroundColor: c.inputBg }]}>
          {insight.metrics.map((m, idx) => (
            <View
              key={idx}
              style={[
                styles.metricRow,
                idx !== insight.metrics.length - 1 && {
                  borderBottomWidth: StyleSheet.hairlineWidth,
                  borderBottomColor: c.border,
                },
              ]}
            >
              <Text style={[styles.metricLabel, { color: c.textMuted }]}>{m.label}</Text>
              <Text style={[styles.metricValue, { color: c.text }]} numeric>{m.value}</Text>
            </View>
          ))}
        </View>

        {/* Strategic Recommendation */}
        <View style={[styles.adviceBox, { backgroundColor: c.cardTotalBg }]}>
          <View style={styles.adviceTitleRow}>
            <Ionicons name="bulb-outline" size={16} color={toneInk} />
            <Text style={[styles.adviceTitle, { color: toneInk }]}>
              Suggested action
            </Text>
          </View>
          <Text style={[styles.adviceBody, { color: c.text }]}>
            {insight.advice}
          </Text>
        </View>

        <AppButton
          colors={c}
          label="Got it"
          variant="primary"
          size="md"
          onPress={onClose}
        />
      </ScrollView>
    </AnimatedSheetModal>
  );
});

InsightDetailModal.displayName = 'InsightDetailModal';

const styles = StyleSheet.create({
  sheet: {
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    paddingHorizontal: 20,
    paddingTop: 6,
  },
  scrollContent: {
    gap: 14,
    paddingBottom: 6,
  },
  headlineCard: {
    borderRadius: radius.lg,
    padding: 16,
    gap: 10,
  },
  badgeIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalHeadline: {
    fontSize: 17,
    lineHeight: 23,
    letterSpacing: -0.25,
  },
  metricsTable: {
    borderRadius: radius.lg,
    paddingHorizontal: 16,
    paddingVertical: 4,
  },
  metricRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    gap: 12,
  },
  metricLabel: {
    fontSize: 13,
    fontWeight: '500',
    flex: 1,
  },
  metricValue: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  adviceBox: {
    borderRadius: radius.lg,
    padding: 15,
    gap: 6,
  },
  adviceTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  adviceTitle: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  adviceBody: {
    fontSize: 13.5,
    lineHeight: 20,
  },
});
