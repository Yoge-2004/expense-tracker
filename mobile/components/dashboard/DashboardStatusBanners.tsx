/**
 * @file DashboardStatusBanners.tsx
 * @description Encapsulates empty-state network error recovery and local device-gap
 * restore banners for the primary financial dashboard screen (SRP).
 */

import React from 'react';
import { View, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText as Text } from '../primitives/ThemedText';
import { AmbientAura } from '../primitives/AmbientAura';
import { dashboardStyles as styles } from './dashboardStyles';
import type { ThemeColors } from '../../constants/theme';

interface DashboardErrorStateProps {
  colors: ThemeColors;
  errorMessage: string;
  onRetry: () => void;
}

/** Full-screen recovery state shown when initial ledger hydration fails with no cached data. */
export function DashboardErrorState({
  colors: c,
  errorMessage,
  onRetry,
}: DashboardErrorStateProps) {
  return (
    <View style={[styles.errorWrapper, { backgroundColor: c.bg }]}>
      <AmbientAura />
      <View style={styles.errorCard}>
        <View style={[styles.errorIconBox, { backgroundColor: c.danger + '1A' }]}>
          <Ionicons name="cloud-offline-outline" size={38} color={c.danger} />
        </View>
        <Text style={[styles.errorTitle, { color: c.text }]}>Unable to Load Ledger</Text>
        <Text style={[styles.errorDesc, { color: c.textMuted }]}>{errorMessage}</Text>
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={onRetry}
          style={[styles.retryBtn, { backgroundColor: c.primary }]}>
          <Ionicons name="refresh" size={18} color={c.onPrimary} />
          <Text style={[styles.retryBtnText, { color: c.onPrimary }]}>Retry Connection</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

interface DeviceGapRestoreBannerProps {
  colors: ThemeColors;
  deviceGap: number;
  onPressRestore: () => void;
}

/** Banner alerting the user when the device holds more local records than the server returned. */
export function DeviceGapRestoreBanner({
  colors: c,
  deviceGap,
  onPressRestore,
}: DeviceGapRestoreBannerProps) {
  if (deviceGap <= 0) {
    return null;
  }

  return (
    <TouchableOpacity
      onPress={onPressRestore}
      style={{
        marginHorizontal: 16,
        marginBottom: 12,
        padding: 12,
        borderRadius: 14,
        borderWidth: 1,
        borderColor: c.accent + '4D',
        backgroundColor: c.fillSubtle,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
      }}
    >
      <View
        style={{
          width: 34,
          height: 34,
          borderRadius: 10,
          backgroundColor: c.accent + '22',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Ionicons name="shield-checkmark-outline" size={19} color={c.accent} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ color: c.text, fontWeight: '700', fontSize: 13.5 }}>
          This phone holds {deviceGap.toLocaleString()} more records than the server
        </Text>
        <Text style={{ color: c.textMuted, fontSize: 12, marginTop: 2 }}>
          Tap to review and restore them safely.
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
    </TouchableOpacity>
  );
}
