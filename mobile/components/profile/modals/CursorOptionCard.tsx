/** Selectable desktop pointer cursor style option card for CursorStyleModal. */
import React from 'react';
import { Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText as Text } from '../../primitives/ThemedText';
import { ThemeColors } from '../../../constants/theme';
import {
  CursorStyleId,
  getFocusRingStyle,
  getPointerCursorStyle,
  readPressState,
  usePointerAndFocusState,
} from '../../../hooks/desktop/useDesktopInteractions';
import { styles } from './cursorStyleModalStyles';

export interface CursorOptionCardProps {
  id: CursorStyleId;
  label: string;
  description: string;
  selected: boolean;
  colors: ThemeColors;
  accent: string;
  onSelect: () => void;
}

export function CursorOptionCard({
  id,
  label,
  description,
  selected,
  colors: c,
  accent,
  onSelect,
}: CursorOptionCardProps) {
  const pointerState = usePointerAndFocusState();

  return (
    <Pressable
      focusable
      {...pointerState.interactiveHandlers}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={`${label}. ${description}`}
      onPress={onSelect}
      style={(pressState) => {
        const { pressed, hovered, focused } = readPressState(pressState, pointerState);
        return [
          styles.optionCard,
          getPointerCursorStyle(false),
          {
            backgroundColor: selected
              ? c.fillStrong
              : hovered || pressed
                ? c.fillSubtle
                : c.surface,
            borderColor: selected ? accent : c.border,
          },
          getFocusRingStyle(focused, accent, 14),
        ];
      }}
    >
      <CursorGlyphPreview id={id} accent={accent} text={c.text} surface={c.bg} />
      <View style={styles.optionTextWrap}>
        <Text style={[styles.optionTitle, { color: c.text }]}>{label}</Text>
        <Text style={[styles.optionDesc, { color: c.textMuted }]}>{description}</Text>
      </View>
      <Ionicons
        name={selected ? 'checkmark-circle' : 'ellipse-outline'}
        size={20}
        color={selected ? accent : c.textMuted}
      />
    </Pressable>
  );
}

function CursorGlyphPreview({
  id,
  accent,
  text,
  surface,
}: {
  id: CursorStyleId;
  accent: string;
  text: string;
  surface: string;
}) {
  if (id === 'system') {
    return (
      <View style={[styles.previewBox, { backgroundColor: surface }]}>
        <Ionicons name="navigate-outline" size={18} color={text} style={{ transform: [{ rotate: '-45deg' }] }} />
      </View>
    );
  }
  if (id === 'minimal') {
    return (
      <View style={[styles.previewBox, { backgroundColor: surface }]}>
        <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: accent }} />
      </View>
    );
  }
  if (id === 'high-contrast') {
    return (
      <View style={[styles.previewBox, { backgroundColor: surface }]}>
        <View
          style={{
            width: 24,
            height: 24,
            borderRadius: 12,
            borderWidth: 2.5,
            borderColor: text,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: accent }} />
        </View>
      </View>
    );
  }
  return (
    <View style={[styles.previewBox, { backgroundColor: surface }]}>
      <View
        style={{
          width: 20,
          height: 20,
          borderRadius: 10,
          borderWidth: 1.5,
          borderColor: accent,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <View style={{ width: 5, height: 5, borderRadius: 2.5, backgroundColor: accent }} />
      </View>
    </View>
  );
}
