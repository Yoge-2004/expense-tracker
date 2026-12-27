/**
 * @file UpdateDownloadStateCard.tsx
 * @description Renders active download progress, ready-to-install confirmation,
 * and initial download/retry controls extracted from {@link ../UpdatePrompt}.
 */
import React from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { ThemedText as Text } from '../primitives/ThemedText';
import { AppButton, SignaturePulseMark } from '../ui';
import type { ThemeColors } from '../../constants/theme';
import { PLAY_PROTECT_GUIDANCE } from '../../services/appUpdate';
import { updatePromptStyles as styles } from './updatePromptStyles';

function formatSize(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return '';
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

interface UpdateDownloadStateCardProps {
  colors: ThemeColors;
  primaryInk: string;
  successInk: string;
  dangerInk: string;
  isDownloading: boolean;
  readyFileUri: string | null;
  canInstallInApp: boolean;
  canInstallPackages: boolean;
  downloadError: string | null;
  percent: number;
  bytesDone: number;
  bytesTotal: number;
  speedText: string;
  etaText: string;
  progressStageLabel: string;
  onStartDownload: () => void;
  onCancelDownload: () => void;
  onInstallNow: () => void;
  onInstallLater: () => void;
  onAllowInstalls: () => void;
  onOpenReleasePage: () => void;
  onDownloadInBrowser: () => void;
  onClose: () => void;
}

export function UpdateDownloadStateCard({
  colors: c,
  primaryInk,
  successInk,
  dangerInk,
  isDownloading,
  readyFileUri,
  canInstallInApp,
  canInstallPackages,
  downloadError,
  percent,
  bytesDone,
  bytesTotal,
  speedText,
  etaText,
  progressStageLabel,
  onStartDownload,
  onCancelDownload,
  onInstallNow,
  onInstallLater,
  onAllowInstalls,
  onOpenReleasePage,
  onDownloadInBrowser,
  onClose,
}: UpdateDownloadStateCardProps) {
  if (isDownloading) {
    return (
      <View style={[styles.progressCard, { backgroundColor: c.inputBg }]} accessibilityLiveRegion="polite">
        <View style={styles.progressHeader}>
          <SignaturePulseMark color={c.primary} accentColor={c.accent} size="md" />
          <View style={styles.flexOne}>
            <Text style={[styles.progressText, { color: c.text }]}>{progressStageLabel}</Text>
            {(bytesDone > 0 || bytesTotal > 0) ? (
              <Text style={[styles.progressSub, { color: c.textMuted }]} numeric>
                {bytesDone > 0 && bytesTotal > 0
                  ? `${formatSize(bytesDone)} of ${formatSize(bytesTotal)}`
                  : formatSize(bytesDone || bytesTotal)}
              </Text>
            ) : null}
          </View>
        </View>

        <View style={[styles.barTrack, { backgroundColor: c.trackBg }]}>
          <View style={[styles.barFill, { width: `${Math.min(100, Math.max(6, percent))}%` }]}>
            <LinearGradient
              colors={[c.primary, c.accent]}
              start={{ x: 0, y: 0.5 }}
              end={{ x: 1, y: 0.5 }}
              style={StyleSheet.absoluteFill}
            />
          </View>
        </View>

        {(speedText || etaText || bytesDone > 0) ? (
          <View style={styles.telemetryRow}>
            <View style={[styles.telemetryPill, { backgroundColor: c.card }]}>
              <Ionicons name="flash-outline" size={13} color={primaryInk} />
              <Text style={[styles.telemetryText, { color: c.text }]} numeric>
                {speedText || 'Measuring…'}
              </Text>
            </View>
            <View style={[styles.telemetryPill, { backgroundColor: c.card }]}>
              <Ionicons name="time-outline" size={13} color={c.textMuted} />
              <Text style={[styles.telemetryText, { color: c.textMuted }]} numeric>
                {etaText || (bytesTotal > bytesDone ? 'Estimating ETA…' : 'Finishing…')}
              </Text>
            </View>
          </View>
        ) : null}

        <Text style={[styles.bgNotice, { color: c.textMuted }]}>
          Continues safely on a background thread with live notification progress and auto-resume.
        </Text>

        <View style={styles.bgActionsRow}>
          <AppButton colors={c} label="Run in background" variant="tonal" size="md" onPress={onClose} style={styles.flexOne} />
          <AppButton colors={c} label="Cancel" variant="ghost" size="md" onPress={onCancelDownload} />
        </View>
      </View>
    );
  }

  if (readyFileUri) {
    return (
      <View style={styles.actionSection}>
        <View style={[styles.readyCard, { backgroundColor: c.cardTotalBg }]}>
          <Ionicons name="checkmark-circle" size={18} color={successInk} />
          <View style={styles.flexOne}>
            <Text style={[styles.hint, { color: c.text }]}>Verified and ready on your device</Text>
            {Platform.OS === 'android' ? (
              <Text style={[styles.playProtectHint, { color: c.textMuted }]}>{PLAY_PROTECT_GUIDANCE}</Text>
            ) : null}
          </View>
        </View>

        {downloadError ? <Text style={[styles.error, { color: dangerInk }]}>{downloadError}</Text> : null}

        <AppButton
          colors={c}
          label={canInstallPackages ? 'Install now' : 'Allow & install'}
          icon={canInstallPackages ? 'download-outline' : 'lock-open-outline'}
          variant="primary"
          size="lg"
          onPress={canInstallPackages ? onInstallNow : onAllowInstalls}
        />
        <AppButton colors={c} label="Install later from notification" variant="tonal" size="md" onPress={onInstallLater} />
      </View>
    );
  }

  return (
    <View style={styles.actionSection}>
      {downloadError ? (
        <View style={[styles.errorBox, { backgroundColor: c.cardCountBg }]}>
          <Ionicons name="alert-circle-outline" size={16} color={dangerInk} />
          <Text style={[styles.error, { color: dangerInk, flex: 1, textAlign: 'left', marginBottom: 0 }]}>
            {downloadError}
          </Text>
        </View>
      ) : null}

      <AppButton
        colors={c}
        label={downloadError ? 'Try again' : canInstallInApp ? 'Download & update' : 'Open download page'}
        icon={canInstallInApp ? 'cloud-download-outline' : 'open-outline'}
        variant="primary"
        size="lg"
        onPress={canInstallInApp ? onStartDownload : onOpenReleasePage}
      />

      {downloadError ? (
        <View style={styles.fallbackLinks}>
          {canInstallInApp ? (
            <AppButton colors={c} label="Download in browser" variant="tonal" size="sm" onPress={onDownloadInBrowser} style={styles.flexOne} />
          ) : null}
          <AppButton colors={c} label="Release page" variant="tonal" size="sm" onPress={onOpenReleasePage} style={styles.flexOne} />
        </View>
      ) : null}

      <AppButton colors={c} label="Later" variant="ghost" size="md" onPress={onClose} />
    </View>
  );
}
