/**
 * @file ThemeToggleBtn.tsx
 * @description Modern haptic-enabled theme switcher button with instant touch responsiveness.
 * Adapts seamlessly across all screens and headers in the mobile app.
 */

import React, { useCallback } from 'react';
import { Pressable, StyleSheet, StyleProp, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { usePreferences } from '../../context/theme/PreferencesContext';
import { Colors, hitSlop, radius } from '../../constants/theme';

interface ThemeToggleBtnProps {
  style?: StyleProp<ViewStyle>;
}

export const ThemeToggleBtn: React.FC<ThemeToggleBtnProps> = React.memo(({ style }) => {
  const { theme, toggleTheme, themeColors } = usePreferences();
  const isLight = theme === 'light';
  const c = themeColors || Colors[theme];

  const handlePress = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    void toggleTheme();
  }, [toggleTheme]);

  return (
    <Pressable
      onPress={handlePress}
      hitSlop={hitSlop.sm}
      accessibilityRole="button"
      accessibilityLabel={`Switch to ${isLight ? 'Dark' : 'Light'} Theme`}
      style={({ pressed }) => [
        styles.toggleBtn,
        {
          backgroundColor: c.fillSubtle,
          borderColor: c.border,
          opacity: pressed ? 0.7 : 1,
        },
        style,
      ]}
    >
      <Ionicons
        name={isLight ? 'moon-outline' : 'sunny-outline'}
        size={18}
        color={c.textMuted}
      />
    </Pressable>
  );
});

const styles = StyleSheet.create({
  toggleBtn: {
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
});

ThemeToggleBtn.displayName = 'ThemeToggleBtn';
