/**
 * @file ModalHeader.tsx
 * @description Standardized sheet/modal header with editorial Fraunces display title,
 * optional subtitle, leading icon, and accessible pill close control.
 */

import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText as Text } from '../primitives/ThemedText';
import { ThemeColors, ensureColorContrast } from '../../constants/theme';
import { PressScale } from './motion/MotionPrimitives';

export interface ModalHeaderProps {
  colors: ThemeColors;
  title: string;
  subtitle?: string;
  icon?: keyof typeof Ionicons.glyphMap;
  trailing?: React.ReactNode;
  onClose: () => void;
  closeLabel?: string;
}

export const ModalHeader: React.FC<ModalHeaderProps> = React.memo(({
  colors: c,
  title,
  subtitle,
  icon,
  trailing,
  onClose,
  closeLabel = 'Close',
}) => (
  <View style={styles.row}>
    <View style={styles.left}>
      <View style={styles.titleRow}>
        {icon && (
          <Ionicons
            name={icon}
            size={20}
            color={ensureColorContrast(c.primary, c.surface, 4.5)}
          />
        )}
        <Text display style={[styles.title, { color: c.text }]} numberOfLines={1}>
          {title}
        </Text>
      </View>
      {!!subtitle && (
        <Text style={[styles.subtitle, { color: c.textMuted }]} numberOfLines={2}>
          {subtitle}
        </Text>
      )}
    </View>
    <View style={styles.actions}>
      {trailing}
      <PressScale
        onPress={onClose}
        haptic="light"
        scaleTo={0.9}
        hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        style={[styles.closeBtn, { backgroundColor: c.inputBg }]}
        accessibilityLabel={closeLabel}
      >
        <Ionicons name="close" size={18} color={c.text} />
      </PressScale>
    </View>
  </View>
));

ModalHeader.displayName = 'ModalHeader';

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingBottom: 12,
  },
  left: {
    flex: 1,
    minWidth: 0,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    fontSize: 22,
    lineHeight: 28,
    letterSpacing: -0.4,
    flexShrink: 1,
  },
  subtitle: {
    fontSize: 12.5,
    marginTop: 2,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
