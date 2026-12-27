/**
 * @file OfflineBanner.tsx
 * @description Inline single-accent notice for offline/cached states using PressScale
 * and SignaturePulseMark instead of a stock spinner.
 */

import React from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText as Text } from './primitives/ThemedText';
import { PressScale, SignaturePulseMark } from './ui';
import { usePreferences } from '../context/theme/PreferencesContext';
import { Colors, ensureColorContrast, radius, readableTextColor } from '../constants/theme';

interface OfflineBannerProps {
  message: string;
  onRetry: () => void;
  retrying?: boolean;
  tone?: string;
  style?: StyleProp<ViewStyle>;
}

export const OfflineBanner: React.FC<OfflineBannerProps> = React.memo(({
  message,
  onRetry,
  retrying = false,
  tone,
  style,
}) => {
  const { theme, themeColors } = usePreferences();
  const c = themeColors || Colors[theme || 'dark'];
  const bannerTone = tone || c.primary;
  const onTone = tone ? readableTextColor(bannerTone) : (c.onPrimary || readableTextColor(bannerTone));
  const iconTone = ensureColorContrast(bannerTone, c.cardTotalBg, 4.5);

  return (
    <View
      accessibilityRole="alert"
      style={[
        styles.banner,
        { backgroundColor: c.cardTotalBg },
        style,
      ]}
    >
      <View style={[styles.iconBox, { backgroundColor: c.card }]}>
        <Ionicons name="cloud-offline-outline" size={16} color={iconTone} />
      </View>
      <Text style={[styles.message, { color: c.text }]} numberOfLines={2}>
        {message}
      </Text>
      <PressScale
        disabled={retrying}
        haptic="light"
        scaleTo={0.93}
        onPress={onRetry}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        accessibilityLabel="Retry loading data"
        style={[styles.retryButton, { backgroundColor: bannerTone }]}
      >
        {retrying ? (
          <SignaturePulseMark size="sm" color={onTone} />
        ) : (
          <>
            <Ionicons name="refresh" size={13} color={onTone} />
            <Text style={[styles.retryText, { color: onTone }]}>Retry</Text>
          </>
        )}
      </PressScale>
    </View>
  );
});

OfflineBanner.displayName = 'OfflineBanner';

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingLeft: 10,
    paddingRight: 10,
    paddingVertical: 10,
    borderRadius: radius.lg,
    marginBottom: 14,
  },
  iconBox: {
    width: 32,
    height: 32,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  message: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '600',
    lineHeight: 17,
  },
  retryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    minWidth: 74,
    minHeight: 34,
    paddingHorizontal: 13,
    borderRadius: radius.pill,
  },
  retryText: {
    fontWeight: '700',
    fontSize: 12,
  },
});
