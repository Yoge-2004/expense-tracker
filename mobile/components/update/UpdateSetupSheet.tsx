/**
 * @file UpdateSetupSheet.tsx
 * @description One-time Android unknown-apps permission setup sheet extracted from {@link ../UpdatePrompt}.
 */
import React from 'react';
import { View } from 'react-native';
import { ThemedText as Text } from '../primitives/ThemedText';
import { AnimatedSheetModal, AppButton, ModalHeader } from '../ui';
import type { ThemeColors } from '../../constants/theme';
import { PLAY_PROTECT_GUIDANCE } from '../../services/appUpdate';
import { updatePromptStyles as styles } from './updatePromptStyles';

interface UpdateSetupSheetProps {
  visible: boolean;
  colors: ThemeColors;
  primaryInk: string;
  bottomInset: number;
  onClose: () => void;
  onAllowUnknownApps: () => void;
}

export function UpdateSetupSheet({
  visible,
  colors: c,
  primaryInk,
  bottomInset,
  onClose,
  onAllowUnknownApps,
}: UpdateSetupSheetProps) {
  return (
    <AnimatedSheetModal
      visible={visible}
      onClose={onClose}
      handleColor={c.borderAccent}
      sheetStyle={[
        styles.sheet,
        {
          backgroundColor: c.card,
          paddingBottom: Math.max(20, bottomInset + 14),
        },
      ]}
    >
      <ModalHeader
        colors={c}
        title="Enable in-app updates"
        subtitle="One-time Android setup"
        icon="shield-checkmark-outline"
        onClose={onClose}
      />

      <View style={[styles.guideCard, { backgroundColor: c.cardTotalBg }]}>
        <View style={styles.guideItem}>
          <View style={[styles.stepBadge, { backgroundColor: c.primary }]}>
            <Text style={[styles.stepBadgeText, { color: c.onPrimary }]}>1</Text>
          </View>
          <Text style={[styles.guideStep, { color: c.text }]}>
            Allow <Text style={styles.bold}>Install unknown apps</Text> for Expense Tracker so future releases install directly without browser detours.
          </Text>
        </View>
        <View style={styles.guideItem}>
          <View style={[styles.stepBadge, { backgroundColor: c.fillStrong }]}>
            <Text style={[styles.stepBadgeText, { color: primaryInk }]}>2</Text>
          </View>
          <Text style={[styles.guideStep, { color: c.textMuted }]}>
            {PLAY_PROTECT_GUIDANCE}
          </Text>
        </View>
      </View>

      <View style={styles.stackActions}>
        <AppButton
          colors={c}
          label="Allow unknown apps"
          icon="lock-open-outline"
          variant="primary"
          size="lg"
          onPress={onAllowUnknownApps}
        />
        <AppButton
          colors={c}
          label="Maybe later"
          variant="ghost"
          size="md"
          onPress={onClose}
        />
      </View>
    </AnimatedSheetModal>
  );
}
