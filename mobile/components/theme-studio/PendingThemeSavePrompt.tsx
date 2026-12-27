/**
 * @file PendingThemeSavePrompt.tsx
 * @description Inline prompt card displayed in ThemeStudioModal immediately after
 * picking or extracting a custom wallpaper so the user can name and save it as a theme profile.
 */

import React from 'react';
import { Image, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { ThemedText as Text, ThemedTextInput as TextInput } from '../primitives/ThemedText';
import { createThemeColors } from '../../context/theme/PreferencesContext';
import { ThemeColors } from '../../constants/theme';
import { PressScale } from '../ui';
import { themeStudioStyles as styles } from './styles';

export interface PendingThemeSavePromptProps {
  colors: ThemeColors;
  theme: Parameters<typeof createThemeColors>[0];
  uri: string;
  palette?: Parameters<typeof createThemeColors>[1];
  themeName: string;
  onChangeThemeName: (name: string) => void;
  onDismiss: () => void;
  onSave: () => void;
}

export const PendingThemeSavePrompt: React.FC<PendingThemeSavePromptProps> = ({
  colors: c,
  theme,
  uri,
  palette,
  themeName,
  onChangeThemeName,
  onDismiss,
  onSave,
}) => {
  const preview = palette ? createThemeColors(theme, palette) : c;
  const swatches = [
    preview.primary,
    preview.accent,
    preview.highlight,
    preview.cardTotalBg,
    preview.cardCountBg,
    preview.card,
  ];

  return (
    <Animated.View
      entering={FadeInDown.duration(220)}
      style={{
        backgroundColor: c.cardTotalBg,
        borderRadius: 20,
        padding: 14,
        marginBottom: 16,
        gap: 10,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Image
          source={{ uri }}
          style={{ width: 44, height: 44, borderRadius: 12 }}
          resizeMode="cover"
        />
        <View style={{ flex: 1, gap: 3 }}>
          <Text style={{ fontSize: 13.5, fontWeight: '700', color: c.text }}>
            Save this wallpaper theme?
          </Text>
          <View style={{ flexDirection: 'row', gap: 5, flexWrap: 'wrap' }}>
            {swatches.map((hex, i) => (
              <View
                key={`${hex}-${i}`}
                style={{
                  width: 16,
                  height: 16,
                  borderRadius: 8,
                  backgroundColor: hex,
                  borderWidth: 1,
                  borderColor: c.border,
                }}
              />
            ))}
          </View>
        </View>
      </View>
      <TextInput
        value={themeName}
        onChangeText={onChangeThemeName}
        placeholder="Theme name"
        placeholderTextColor={c.textMuted}
        maxLength={40}
        style={[styles.urlInput, { backgroundColor: c.surface, color: c.text }]}
      />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <PressScale
          onPress={onDismiss}
          style={[styles.resetButton, { flex: 1, justifyContent: 'center', backgroundColor: c.surface }]}
          accessibilityLabel="Keep wallpaper without saving"
        >
          <Text style={[styles.resetButtonText, { color: c.textMuted }]}>Not now</Text>
        </PressScale>
        <PressScale
          onPress={onSave}
          haptic="medium"
          style={[styles.doneButton, { flex: 1.4, alignItems: 'center', backgroundColor: c.primary }]}
          accessibilityLabel="Save wallpaper theme"
        >
          <Text style={[styles.doneButtonText, { color: c.onPrimary }]}>Save theme</Text>
        </PressScale>
      </View>
    </Animated.View>
  );
};
