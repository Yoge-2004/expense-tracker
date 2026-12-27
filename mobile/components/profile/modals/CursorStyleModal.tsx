/**
 * @file CursorStyleModal.tsx
 * @description Centered dialog / bottom sheet allowing users to select built-in
 * cursor designs, upload or link their own custom mouse cursor (with size and
 * hotspot controls), and toggle touchscreen long-press tooltips.
 */

import React from 'react';
import { ScrollView, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { ThemedText as Text } from '../../primitives/ThemedText';
import { ThemeColors, ensureColorContrast } from '../../../constants/theme';
import { AnimatedSheetModal, LuxurySwitch, ModalHeader } from '../../ui';
import {
  CURSOR_STYLE_OPTIONS,
  useCursorPreference,
} from '../../../hooks/desktop/useDesktopInteractions';
import { CursorOptionCard } from './CursorOptionCard';
import { CustomCursorSection } from '../CustomCursorSection';
import { styles } from './cursorStyleModalStyles';

export interface CursorStyleModalProps {
  visible: boolean;
  onClose: () => void;
  colors: ThemeColors;
  isLight: boolean;
}

export const CursorStyleModal: React.FC<CursorStyleModalProps> = ({
  visible,
  onClose,
  colors: c,
  isLight,
}) => {
  const {
    cursorStyle,
    customCursor,
    touchTooltipsEnabled,
    setCursorStyle,
    setCustomCursor,
    setTouchTooltipsEnabled,
  } = useCursorPreference();

  const accent = ensureColorContrast(c.primary, c.card, 4.5);

  return (
    <AnimatedSheetModal
      visible={visible}
      onClose={onClose}
      sheetStyle={[
        styles.sheet,
        { backgroundColor: c.card, borderColor: c.border },
      ]}
    >
      <ModalHeader
        colors={c}
        title="Pointer & tooltips"
        subtitle="Pick a built-in cursor or add your own custom pointer image"
        onClose={onClose}
      />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.body}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.optionsList}>
          {CURSOR_STYLE_OPTIONS.map((opt) => (
            <CursorOptionCard
              key={opt.id}
              id={opt.id}
              label={opt.label}
              description={opt.description}
              selected={cursorStyle === opt.id}
              colors={c}
              accent={accent}
              onSelect={() => {
                Haptics.selectionAsync().catch(() => {});
                setCursorStyle(opt.id);
              }}
            />
          ))}
        </View>

        <CustomCursorSection
          colors={c}
          accent={accent}
          cursorStyle={cursorStyle}
          customCursor={customCursor}
          setCursorStyle={setCursorStyle}
          setCustomCursor={setCustomCursor}
        />

        <View
          style={[
            styles.toggleCard,
            { backgroundColor: c.surface, borderColor: c.border },
          ]}
        >
          <View style={styles.toggleTextWrap}>
            <Text style={[styles.toggleTitle, { color: c.text }]}>
              Touchscreen long-press tooltips
            </Text>
            <Text style={[styles.toggleSub, { color: c.textMuted }]}>
              Press and hold icon buttons on phones or tablets to preview labels and shortcuts.
            </Text>
          </View>
          <LuxurySwitch
            value={touchTooltipsEnabled}
            onValueChange={setTouchTooltipsEnabled}
            colors={c}
            isLight={isLight}
            accessibilityLabel="Enable touchscreen long-press tooltips"
          />
        </View>
      </ScrollView>
    </AnimatedSheetModal>
  );
};
