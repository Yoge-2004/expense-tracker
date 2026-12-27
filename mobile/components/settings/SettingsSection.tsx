/**
 * @file SettingsSection.tsx
 * @description Reusable grouped settings card container with section heading.
 */

import React from 'react';
import { StyleSheet, View } from 'react-native';
import { ThemedText as Text } from '../primitives/ThemedText';
import { ThemeColors, radius } from '../../constants/theme';

export interface SettingsSectionProps {
  colors: ThemeColors;
  title?: string;
  children: React.ReactNode;
}

export const SettingsSection: React.FC<SettingsSectionProps> = React.memo(({
  colors: c,
  title,
  children,
}) => (
  <View style={styles.section}>
    {!!title && (
      <Text style={[styles.title, { color: c.textMuted }]}>{title}</Text>
    )}
    <View style={[styles.card, { backgroundColor: c.card }]}>
      {children}
    </View>
  </View>
));

SettingsSection.displayName = 'SettingsSection';

const styles = StyleSheet.create({
  section: {
    marginBottom: 20,
  },
  title: {
    fontSize: 12.5,
    fontWeight: '600',
    letterSpacing: 0.1,
    marginBottom: 8,
    marginLeft: 4,
  },
  card: {
    borderRadius: radius.lg,
    overflow: 'hidden',
  },
});
