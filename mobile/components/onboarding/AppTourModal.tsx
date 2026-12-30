/**
 * @file AppTourModal.tsx
 * @description Interactive step-by-step guided tour modal for new users.
 * Theme-aware, skippable, and replayable from Help Guide.
 */

import React, { useEffect, useState } from 'react';
import { StyleSheet, View, ScrollView, TouchableOpacity, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { ThemedText as Text } from '../primitives/ThemedText';
import { useAuth } from '../../context/auth/AuthContext';
import { Colors, ensureColorContrast } from '../../constants/theme';
import { AnimatedSheetModal, AppButton } from '../ui';
import { APP_TOUR_STEPS } from './appTourSteps';

export interface AppTourModalProps {
  visible: boolean;
  onClose: () => void;
}

export const AppTourModal: React.FC<AppTourModalProps> = ({ visible, onClose }) => {
  const { theme, themeColors } = useAuth();
  const c = themeColors || Colors[theme];
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const [stepIndex, setStepIndex] = useState(0);

  useEffect(() => {
    if (visible) setStepIndex(0);
  }, [visible]);

  const totalSteps = APP_TOUR_STEPS.length;
  const step = APP_TOUR_STEPS[stepIndex] ?? APP_TOUR_STEPS[0];
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === totalSteps - 1;
  const primaryInk = ensureColorContrast(c.primary, c.surface, 4.5);
  const cardInk = ensureColorContrast(c.primary, c.inputBg, 4.5);

  const goToStep = (next: number) => {
    const clamped = Math.max(0, Math.min(totalSteps - 1, next));
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setStepIndex(clamped);
  };

  const handlePrimaryAction = () => {
    if (isLast) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      onClose();
      return;
    }
    goToStep(stepIndex + 1);
  };

  return (
    <AnimatedSheetModal
      visible={visible}
      onClose={onClose}
      handleColor={c.textMuted + '40'}
      sheetStyle={[
        styles.sheet,
        { backgroundColor: c.surface, maxHeight: height * 0.88, paddingBottom: Math.max(16, insets.bottom) },
      ]}
    >
      <View style={styles.topRow}>
        <View style={[styles.stepPill, { backgroundColor: c.primary + '1C' }]}>
          <Text style={[styles.stepPillText, { color: primaryInk }]}>
            {`${step.badge} · ${stepIndex + 1} of ${totalSteps}`}
          </Text>
        </View>
        {!isLast && (
          <TouchableOpacity onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="Skip app tour">
            <Text style={[styles.skipText, { color: c.textMuted }]}>Skip</Text>
          </TouchableOpacity>
        )}
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        <View style={[styles.heroIconWrap, { backgroundColor: c.primary + '1C', borderColor: c.primary + '36' }]}>
          <Ionicons name={step.icon} size={34} color={primaryInk} />
        </View>

        <Text style={[styles.title, { color: c.text }]}>{step.title}</Text>
        <Text style={[styles.description, { color: c.textMuted }]}>{step.description}</Text>

        <View style={[styles.highlightsCard, { backgroundColor: c.inputBg, borderColor: c.border }]}>
          {step.highlights.map((item, idx) => (
            <View key={idx} style={styles.highlightRow}>
              <Ionicons name="checkmark-circle-outline" size={18} color={cardInk} style={styles.highlightIcon} />
              <Text style={[styles.highlightText, { color: c.text }]}>{item}</Text>
            </View>
          ))}
        </View>
      </ScrollView>

      <View style={styles.dotsRow} accessibilityRole="tablist">
        {APP_TOUR_STEPS.map((item, idx) => {
          const active = idx === stepIndex;
          return (
            <TouchableOpacity
              key={item.id}
              onPress={() => goToStep(idx)}
              hitSlop={8}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              accessibilityLabel={`Go to step ${idx + 1}: ${item.title}`}
              style={[
                styles.dot,
                { width: active ? 22 : 8, backgroundColor: active ? c.primary : c.textMuted + '40' },
              ]}
            />
          );
        })}
      </View>

      <View style={[styles.footer, { borderTopColor: c.border }]}>
        {!isFirst && (
          <AppButton
            colors={c}
            label="Back"
            variant="tonal"
            size="lg"
            onPress={() => goToStep(stepIndex - 1)}
            style={styles.backBtn}
            accessibilityLabel="Previous tour step"
          />
        )}
        <AppButton
          colors={c}
          label={isLast ? 'Get started' : 'Next'}
          icon={isLast ? 'checkmark' : 'arrow-forward'}
          iconPosition="right"
          variant="primary"
          size="lg"
          onPress={handlePrimaryAction}
          style={styles.nextBtn}
          accessibilityLabel={isLast ? 'Finish app tour' : 'Next tour step'}
        />
      </View>
    </AnimatedSheetModal>
  );
};

const styles = StyleSheet.create({
  sheet: { borderTopLeftRadius: 28, borderTopRightRadius: 28, maxWidth: 560, overflow: 'hidden' },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 22, paddingTop: 14, paddingBottom: 6 },
  stepPill: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: 999 },
  stepPillText: { fontSize: 12, fontWeight: '700', letterSpacing: 0.2 },
  skipText: { fontSize: 14, fontWeight: '600' },
  content: { paddingHorizontal: 22, paddingTop: 14, paddingBottom: 12 },
  heroIconWrap: { width: 68, height: 68, borderRadius: 20, borderWidth: 1, justifyContent: 'center', alignItems: 'center', marginBottom: 16 },
  title: { fontSize: 22, fontWeight: '700', lineHeight: 28, marginBottom: 8 },
  description: { fontSize: 14.5, lineHeight: 21, marginBottom: 18 },
  highlightsCard: { borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, padding: 14, gap: 12 },
  highlightRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  highlightIcon: { marginTop: 1 },
  highlightText: { flex: 1, fontSize: 13.5, lineHeight: 19.5 },
  dotsRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 12 },
  dot: { height: 8, borderRadius: 999 },
  footer: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 22, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth },
  backBtn: { flex: 0.42 },
  nextBtn: { flex: 1 },
});
