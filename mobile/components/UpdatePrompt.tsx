/**
 * @file UpdatePrompt.tsx
 * @description The "Update available" popup shown when the app launches (and when the banner or the push
 * notification is tapped). On Android it downloads the APK inside the app in the background and offers
 * clear choices: "Install Now" or "Install Later (on exit)". Allows closing or running in the background anytime.
 */

import React, { useEffect } from 'react';
import {
  ActivityIndicator,
  Linking,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Switch,
  useWindowDimensions,
  View,
} from 'react-native';
import { ThemedText as Text } from './ThemedText';
import { FormattedReleaseNotes } from './FormattedReleaseNotes';
import { Ionicons } from '@expo/vector-icons';
import { Colors } from '../constants/theme';
import { useAuth } from '../context/AuthContext';
import { useUpdate } from '../context/UpdateContext';
import {
  AppReleaseInfo,
  PLAY_PROTECT_GUIDANCE,
  formatDownloadEta,
  formatDownloadSpeed,
  isTrustedGitHubUpdateUrl,
  warmUpDownload,
} from '../services/appUpdate';

interface UpdatePromptProps {
  visible: boolean;
  info: AppReleaseInfo | null;
  setupOnly?: boolean;
  onClose: () => void;
}

const BUTTON_INK = '#14110A';

function formatSize(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return '';
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function UpdatePrompt({ visible, info, setupOnly = false, onClose }: UpdatePromptProps) {
  const { theme, themeColors } = useAuth();
  const c = themeColors || Colors[theme];
  const { height: windowHeight } = useWindowDimensions();

  const {
    isDownloading,
    downloadProgress,
    downloadError,
    readyFileUri,
    canInstallPackages,
    autoUpdateConfig,
    startDownload,
    cancelDownload,
    installNow,
    installLater,
    dismissError,
    openUnknownAppsSettings,
    setAutoUpdateEnabled,
  } = useUpdate();

  const handleClose = () => {
    dismissError();
    onClose();
  };

  const apkUrl = info?.apkDownloadUrl;
  useEffect(() => {
    if (visible && apkUrl && Platform.OS === 'android') {
      warmUpDownload(apkUrl);
    }
  }, [visible, apkUrl]);

  if (setupOnly && !info) {
    return (
      <Modal
        visible={visible}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={handleClose}
      >
        <View style={styles.backdrop}>
          <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.borderAccent }]}>
            <View style={[styles.iconWrap, { backgroundColor: c.primary }]}>
              <Ionicons name="shield-checkmark-outline" size={26} color={BUTTON_INK} />
            </View>
            <Text style={[styles.title, { color: c.ink }]}>Enable In-App Updates</Text>
            <Text style={[styles.versions, { color: c.inkDim }]}>One-time Android setup</Text>

            <View style={[styles.guideCard, { backgroundColor: c.inputBg, borderColor: c.border }]}>
              <Text style={[styles.guideStep, { color: c.ink }]}>
                1. Allow <Text style={{ fontWeight: '800' }}>&quot;Install unknown apps&quot;</Text> from Expense Tracker so future releases install directly without browser detours.
              </Text>
              <Text style={[styles.guideStep, { color: c.inkDim, marginTop: 8 }]}>
                2. {PLAY_PROTECT_GUIDANCE}
              </Text>
            </View>

            <Pressable
              onPress={() => void openUnknownAppsSettings()}
              accessibilityRole="button"
              style={[styles.primaryButton, { backgroundColor: c.primary, marginTop: 12 }]}
            >
              <Text style={styles.primaryText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.82}>
                Allow Unknown Apps
              </Text>
            </Pressable>

            <Pressable onPress={handleClose} accessibilityRole="button" style={styles.secondaryButton}>
              <Text style={[styles.secondaryText, { color: c.inkDim }]}>Maybe Later</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    );
  }

  if (!info) {
    return null;
  }

  const canInstallInApp = Platform.OS === 'android' && !!info.apkDownloadUrl;
  const size = formatSize(info.apkSize);
  const percent = downloadProgress?.percent || 0;
  const bytesDone = downloadProgress?.downloadedBytes || 0;
  const bytesTotal = downloadProgress?.totalBytes || info.apkSize || 0;
  const speedText = formatDownloadSpeed(downloadProgress?.bytesPerSecond);
  const etaText = formatDownloadEta(downloadProgress?.etaSeconds);
  const stage = downloadProgress?.stage || '';

  const openReleasePage = () => {
    if (isTrustedGitHubUpdateUrl(info.releaseUrl)) { Linking.openURL(info.releaseUrl).catch(() => undefined); }
    handleClose();
  };

  const allowInstalls = () => {
    openUnknownAppsSettings().catch(() => undefined);
  };

  const downloadInBrowser = () => {
    if (isTrustedGitHubUpdateUrl(info.apkDownloadUrl)) {
      Linking.openURL(info.apkDownloadUrl!).catch(() => undefined);
    }
  };

  const progressStageLabel = stage.startsWith('retrying')
    ? `Resuming connection… ${Math.round(percent)}%`
    : bytesDone > 0
    ? `Downloading… ${Math.round(percent)}%`
    : 'Connecting to GitHub CDN…';

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={handleClose}
    >
      <View style={styles.backdrop}>
        <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.borderAccent }]}>
          {/* Header Icon */}
          <View
            style={[
              styles.iconWrap,
              { backgroundColor: readyFileUri ? c.teal : c.primary },
            ]}
          >
            <Ionicons
              name={
                readyFileUri
                  ? 'checkmark-circle-outline'
                  : isDownloading
                  ? 'cloud-download-outline'
                  : 'sparkles-outline'
              }
              size={26}
              color={BUTTON_INK}
            />
          </View>

          {/* Title and version */}
          <Text style={[styles.title, { color: c.ink }]}>
            {readyFileUri
              ? 'Update Ready to Install'
              : isDownloading
              ? 'Downloading Update…'
              : 'Update Available'}
          </Text>

          <Text style={[styles.versions, { color: c.inkDim }]}>
            v{info.currentVersion} → {info.latestVersion}
            {size ? `  ·  ${size}` : ''}
          </Text>

          {/* Release Notes */}
          {info.releaseNotes && !isDownloading ? (
            <FormattedReleaseNotes
              rawNotes={info.releaseNotes}
              colors={c}
              maxHeight={Math.max(160, Math.round(windowHeight * 0.32))}
            />
          ) : null}

          {/* Permission / Play Protect readiness strip on Android */}
          {Platform.OS === 'android' && !canInstallPackages ? (
            <Pressable
              onPress={allowInstalls}
              accessibilityRole="button"
              style={[styles.permWarningBox, { backgroundColor: c.primary + '16', borderColor: c.primary + '55' }]}
            >
              <Ionicons name="lock-open-outline" size={16} color={c.primary} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.permWarningTitle, { color: c.ink }]}>
                  Enable &quot;Install unknown apps&quot;
                </Text>
                <Text style={[styles.permWarningSub, { color: c.inkDim }]}>
                  Tap here to allow installs from Expense Tracker before updating.
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={c.primary} />
            </Pressable>
          ) : null}

          {/* State 1: Active Background Download with Live Speed, ETA & Progress */}
          {isDownloading ? (
            <View style={styles.progress} accessibilityLiveRegion="polite">
              <ActivityIndicator color={c.primary} />
              <Text style={[styles.progressText, { color: c.ink }]}>
                {progressStageLabel}
                {bytesDone > 0 && bytesTotal > 0
                  ? `  ·  ${formatSize(bytesDone)} / ${formatSize(bytesTotal)}`
                  : bytesDone > 0
                  ? `  ·  ${formatSize(bytesDone)}`
                  : ''}
              </Text>

              {(speedText || etaText || bytesDone > 0) ? (
                <View style={styles.telemetryRow}>
                  <View style={[styles.telemetryPill, { backgroundColor: c.primary + '18', borderColor: c.primary + '44' }]}>
                    <Ionicons name="flash-outline" size={12} color={c.primary} />
                    <Text style={[styles.telemetryText, { color: c.primary }]}>
                      {speedText || 'Measuring…'}
                    </Text>
                  </View>
                  <View style={[styles.telemetryPill, { backgroundColor: c.inputBg, borderColor: c.border }]}>
                    <Ionicons name="time-outline" size={12} color={c.inkDim} />
                    <Text style={[styles.telemetryText, { color: c.inkDim }]}>
                      {etaText || (bytesTotal > bytesDone ? 'Calculating ETA…' : 'Finishing…')}
                    </Text>
                  </View>
                </View>
              ) : null}

              <View style={[styles.bar, { backgroundColor: c.border }]}>
                <View
                  style={[
                    styles.barFill,
                    {
                      backgroundColor: c.primary,
                      width: `${Math.min(100, Math.max(5, percent))}%`,
                    },
                  ]}
                />
              </View>

              <Text style={[styles.bgNotice, { color: c.inkDim }]}>
                Runs on a background daemon thread with live notification progress and automatic resume.
              </Text>

              <View style={styles.bgActionsRow}>
                <Pressable
                  onPress={handleClose}
                  accessibilityRole="button"
                  style={[styles.primaryButton, { flex: 1, backgroundColor: c.fillStrong }]}
                >
                  <Text
                    style={[styles.primaryText, { color: c.ink }]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.82}
                  >
                    Run in Background
                  </Text>
                </Pressable>
                <Pressable
                  onPress={cancelDownload}
                  accessibilityRole="button"
                  style={[styles.cancelDownloadBtn, { borderColor: c.border }]}
                >
                  <Text style={[styles.secondaryText, { color: c.inkDim }]} numberOfLines={1}>
                    Cancel
                  </Text>
                </Pressable>
              </View>
            </View>
          ) : readyFileUri ? (
            /* State 2: Download complete, prompt to install now or later */
            <View style={styles.actionSection}>
              <Text style={[styles.hint, { color: c.ink }]}>
                Verified and ready on your device.
              </Text>
              {Platform.OS === 'android' ? (
                <Text style={[styles.playProtectHint, { color: c.inkDim }]}>
                  {PLAY_PROTECT_GUIDANCE}
                </Text>
              ) : null}

              {downloadError ? <Text style={styles.error}>{downloadError}</Text> : null}

              <Pressable
                onPress={canInstallPackages ? installNow : allowInstalls}
                accessibilityRole="button"
                style={[styles.primaryButton, { backgroundColor: c.primary }]}
              >
                <Text style={styles.primaryText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.82}>
                  {canInstallPackages ? 'Install Now' : 'Allow & Install'}
                </Text>
              </Pressable>

              <Pressable
                onPress={installLater}
                accessibilityRole="button"
                style={[styles.secondaryButton, { marginTop: 4 }]}
              >
                <Text
                  style={[styles.secondaryText, { color: c.primary, fontWeight: '800' }]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.82}
                >
                  Install Later (from notification)
                </Text>
              </Pressable>
            </View>
          ) : (
            /* State 3: Ready to initiate update */
            <View style={styles.actionSection}>
              {downloadError ? <Text style={styles.error}>{downloadError}</Text> : null}

              <Pressable
                onPress={canInstallInApp ? startDownload : openReleasePage}
                accessibilityRole="button"
                style={[styles.primaryButton, { backgroundColor: c.primary }]}
              >
                <Text style={styles.primaryText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.82}>
                  {downloadError ? 'Try Again' : canInstallInApp ? 'Download & Update' : 'Open Download Page'}
                </Text>
              </Pressable>

              {downloadError ? (
                <>
                  {canInstallInApp ? (
                    <Pressable onPress={downloadInBrowser} accessibilityRole="button" style={styles.secondaryButton}>
                      <Text style={[styles.secondaryText, { color: c.primary }]}>Download in browser</Text>
                    </Pressable>
                  ) : null}
                  <Pressable onPress={openReleasePage} accessibilityRole="button" style={styles.secondaryButton}>
                    <Text style={[styles.secondaryText, { color: c.primary }]}>Open release page</Text>
                  </Pressable>
                </>
              ) : null}

              <Pressable onPress={handleClose} accessibilityRole="button" style={styles.secondaryButton}>
                <Text style={[styles.secondaryText, { color: c.inkDim }]}>Later</Text>
              </Pressable>
            </View>
          )}

          {/* Auto-update daemon toggle */}
          {Platform.OS === 'android' ? (
            <View style={[styles.autoRow, { borderTopColor: c.border }]}>
              <View style={{ flex: 1, paddingRight: 10 }}>
                <Text style={[styles.autoTitle, { color: c.ink }]}>Automatic Daemon Updates</Text>
                <Text style={[styles.autoSub, { color: c.inkDim }]}>
                  Check, download &amp; prepare new APK updates automatically
                </Text>
              </View>
              <Switch
                value={autoUpdateConfig.enabled}
                onValueChange={(v) => void setAutoUpdateEnabled(v)}
                trackColor={{ false: c.border, true: c.primary }}
              />
            </View>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    maxHeight: '92%',
    borderRadius: 24,
    borderWidth: 1,
    padding: 20,
    alignItems: 'stretch',
  },
  iconWrap: {
    alignSelf: 'center',
    width: 50,
    height: 50,
    borderRadius: 25,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  title: {
    fontSize: 19,
    fontWeight: '800',
    textAlign: 'center',
  },
  versions: {
    fontSize: 13,
    textAlign: 'center',
    marginTop: 4,
    marginBottom: 12,
  },
  guideCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
  },
  guideStep: {
    fontSize: 13,
    lineHeight: 19,
  },
  permWarningBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
    marginTop: 8,
    marginBottom: 6,
  },
  permWarningTitle: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  permWarningSub: {
    fontSize: 11.5,
    lineHeight: 15,
    marginTop: 1,
  },
  actionSection: {
    gap: 6,
    marginTop: 8,
  },
  hint: {
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '600',
    textAlign: 'center',
    marginBottom: 4,
  },
  playProtectHint: {
    fontSize: 11.5,
    lineHeight: 16,
    textAlign: 'center',
    marginBottom: 8,
  },
  bgNotice: {
    fontSize: 11.5,
    textAlign: 'center',
    lineHeight: 16,
    marginTop: 4,
    paddingHorizontal: 6,
  },
  progress: {
    width: '100%',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10,
  },
  progressText: {
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
  },
  telemetryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  telemetryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  telemetryText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  bar: {
    alignSelf: 'stretch',
    height: 7,
    borderRadius: 999,
    overflow: 'hidden',
  },
  barFill: {
    height: 7,
    borderRadius: 999,
  },
  bgActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    alignSelf: 'stretch',
    marginTop: 6,
  },
  cancelDownloadBtn: {
    minHeight: 48,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  error: {
    color: '#C0584B',
    fontSize: 12.5,
    textAlign: 'center',
    marginBottom: 8,
  },
  primaryButton: {
    alignSelf: 'stretch',
    width: '100%',
    minHeight: 48,
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryText: {
    color: BUTTON_INK,
    fontSize: 14.5,
    fontWeight: '800',
    textAlign: 'center',
  },
  secondaryButton: {
    alignSelf: 'stretch',
    paddingVertical: 9,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryText: {
    fontSize: 13.5,
    fontWeight: '700',
    textAlign: 'center',
  },
  autoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderTopWidth: 1,
    marginTop: 10,
    paddingTop: 10,
  },
  autoTitle: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  autoSub: {
    fontSize: 11,
    lineHeight: 15,
    marginTop: 1,
  },
});
