/**
 * @file SectionHeader.tsx
 * @description Standardized editorial section header with optional subtitle, count pill,
 * and right action slot (SRP & OCP).
 */

import React from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { ThemedText as Text } from '../primitives/ThemedText';
import { ThemeColors, ensureColorContrast } from '../../constants/theme';

export interface SectionHeaderProps {
  colors: ThemeColors;
  title: string;
  subtitle?: string;
  count?: number | string;
  action?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}

export const SectionHeader: React.FC<SectionHeaderProps> = React.memo(({
  colors: c,
  title,
  subtitle,
  count,
  action,
  style,
}) => (
  <View style={[styles.row, style]}>
    <View style={styles.left}>
      <View style={styles.titleRow}>
        <Text display style={[styles.title, { color: c.text }]} numberOfLines={1}>
          {title}
        </Text>
        {count !== undefined && (
          <Text
            numeric
            style={[styles.count, { color: ensureColorContrast(c.primary, c.bg, 4.5) }]}
          >
            {count}
          </Text>
        )}
      </View>
      {!!subtitle && (
        <Text style={[styles.subtitle, { color: c.textMuted }]}>{subtitle}</Text>
      )}
    </View>
    {action}
  </View>
));

SectionHeader.displayName = 'SectionHeader';

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  left: {
    flex: 1,
    minWidth: 0,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
  },
  title: {
    fontSize: 22,
    lineHeight: 28,
    letterSpacing: -0.4,
    flexShrink: 1,
  },
  count: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 12,
    marginTop: 1,
  },
});
