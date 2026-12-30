/**
 * @file UpdateBanner.tsx
 * @description Slim single-accent top bar announcing an available update, active download
 * telemetry (with SignaturePulseMark), or install readiness. Follows active theme tokens.
 */

import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ThemedText as Text } from '../primitives/ThemedText';
import { PressScale, SignaturePulseMark } from '../ui';
import { useUpdate } from '../../context/update/UpdateContext';
import { usePreferences } from '../../context/theme/PreferencesContext';
import { Colors, readableTextColor, radius } from '../../constants/theme';
import { formatDownloadEta, formatDownloadSpeed, formatVersionLabel } from '../../services/appUpdate';

export const UpdateBanner: React.FC = React.memo(() => {
  const { info, hasUpdate, openPrompt, isDownloading, downloadProgress, readyFileUri } = useUpdate();
  const { theme, themeColors } = usePreferences();
  const c = themeColors || Colors[theme || 'dark'];
  const bannerStart = readyFileUri ? c.success : c.primary;
  const bannerEnd = readyFileUri ? c.teal : c.primaryGradientEnd;
  const bannerInk = readyFileUri ? c.onSuccess : (c.onPrimary || readableTextColor(bannerStart));
  const insets = useSafeAreaInsets();

  if (!hasUpdate || !info) {
    return null;
  }

  const percent = downloadProgress?.percent || 0;
  const speed = formatDownloadSpeed(downloadProgress?.bytesPerSecond);
  const eta = formatDownloadEta(downloadProgress?.etaSeconds);
  const downloadingText = [
    `Downloading ${percent}%`,
    speed || undefined,
    eta || undefined,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <PressScale
      onPress={openPrompt}
      haptic="light"
      scaleTo={0.985}
      accessibilityLabel={
        readyFileUri
          ? `Update ready to install, version ${info.latestVersion}. Tap to install.`
          : isDownloading
            ? `Downloading update, ${percent}% completed. Tap to view.`
            : `Update available, version ${info.latestVersion}. Tap to update.`
      }
      style={styles.outer}
    >
      <LinearGradient
        colors={[bannerStart, bannerEnd]}
        start={{ x: 0, y: 0.5 }}
        end={{ x: 1, y: 0.5 }}
        style={[styles.banner, { paddingTop: insets.top + 8 }]}
      >
        <View style={styles.row}>
          {isDownloading ? (
            <SignaturePulseMark color={bannerInk} size="sm" />
          ) : (
            <Ionicons
              name={readyFileUri ? 'checkmark-circle' : 'sparkles-outline'}
              size={17}
              color={bannerInk}
            />
          )}
          <Text style={[styles.text, { color: bannerInk }]} numberOfLines={1} numeric={isDownloading}>
            {readyFileUri
              ? `Update ready · ${formatVersionLabel(info.latestVersion)}`
              : isDownloading
                ? downloadingText
                : `Update available · ${formatVersionLabel(info.latestVersion)}`}
          </Text>
          <View style={[styles.cta, { backgroundColor: bannerInk }]}>
            <Text style={[styles.ctaText, { color: bannerStart }]}>
              {readyFileUri ? 'Install' : isDownloading ? 'View' : 'Update'}
            </Text>
          </View>
        </View>
      </LinearGradient>
    </PressScale>
  );
});

UpdateBanner.displayName = 'UpdateBanner';

export default UpdateBanner;

const styles = StyleSheet.create({
  outer: {
    width: '100%',
  },
  banner: {
    paddingBottom: 9,
    paddingHorizontal: 16,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  text: {
    flex: 1,
    fontSize: 13,
    fontWeight: '700',
  },
  cta: {
    borderRadius: radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  ctaText: {
    fontSize: 11.5,
    fontWeight: '800',
  },
});
