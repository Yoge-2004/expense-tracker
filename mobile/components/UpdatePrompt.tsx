/**
 * @file UpdatePrompt.tsx
 * @description Standardized release-update sheet using AnimatedSheetModal, ModalHeader,
 * AppButton, LuxurySwitch, SignaturePulseMark, and layered accent-tinted surfaces.
 * On Android it downloads the APK inside the app on a background daemon and offers
 * "Install Now" or "Install Later" choices with live speed/ETA telemetry.
 */

import React, { useEffect } from 'react';
import {
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ThemedText as Text } from './ThemedText';
import { FormattedReleaseNotes } from './FormattedReleaseNotes';
import {
  AnimatedSheetModal,
  AppButton,
  LuxurySwitch,
  ModalHeader,
  PressScale,
  SignaturePulseMark,
} from './ui';
import { Colors, ensureColorContrast, radius } from '../constants/theme';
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

function formatSize(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return '';
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Interactive in-app update dialog displaying release notes, download progress, and APK installation controls. */
export default function UpdatePrompt({ visible, info, setupOnly = false, onClose }: UpdatePromptProps) {
  const { theme, themeColors } = useAuth();
  const c = themeColors || Colors[theme];
  const isLight = theme === 'light';
  const insets = useSafeAreaInsets();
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

  const primaryInk = ensureColorContrast(c.primary, c.card, 4.5);
  const successInk = ensureColorContrast(c.success, c.card, 4.5);
  const dangerInk = ensureColorContrast(c.danger, c.card, 4.5);

  if (setupOnly && !info) {
    return (
      <AnimatedSheetModal
        visible={visible}
        onClose={handleClose}
        handleColor={c.borderAccent}
        sheetStyle={[
          styles.sheet,
          {
            backgroundColor: c.card,
            paddingBottom: Math.max(20, insets.bottom + 14),
          },
        ]}
      >
        <ModalHeader
          colors={c}
          title="Enable in-app updates"
          subtitle="One-time Android setup"
          icon="shield-checkmark-outline"
          onClose={handleClose}
        />

        <View style={[styles.guideCard, { backgroundColor: c.cardTotalBg }]}>
          <View style={styles.guideItem}>
            <View style={[styles.stepBadge, { backgroundColor: c.primary }]}>
              <Text style={[styles.stepBadgeText, { color: c.onPrimary }]}>1</Text>
            </View>
            <Text style={[styles.guideStep, { color: c.text }]}>
              Allow <Text style={styles.bold}>Install unknown apps</Text> for Expense Tracker so future releases install directly without browser detours.
            </Text>
          </View>
          <View style={styles.guideItem}>
            <View style={[styles.stepBadge, { backgroundColor: c.fillStrong }]}>
              <Text style={[styles.stepBadgeText, { color: primaryInk }]}>2</Text>
            </View>
            <Text style={[styles.guideStep, { color: c.textMuted }]}>
              {PLAY_PROTECT_GUIDANCE}
            </Text>
          </View>
        </View>

        <View style={styles.stackActions}>
          <AppButton
            colors={c}
            label="Allow unknown apps"
            icon="lock-open-outline"
            variant="primary"
            size="lg"
            onPress={() => void openUnknownAppsSettings()}
          />
          <AppButton
            colors={c}
            label="Maybe later"
            variant="ghost"
            size="md"
            onPress={handleClose}
          />
        </View>
      </AnimatedSheetModal>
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
    if (isTrustedGitHubUpdateUrl(info.releaseUrl)) {
      Linking.openURL(info.releaseUrl).catch(() => undefined);
    }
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
    ? `Resuming connection · ${Math.round(percent)}%`
    : bytesDone > 0
      ? `Downloading · ${Math.round(percent)}%`
      : 'Connecting to GitHub CDN…';

  const heroTitle = readyFileUri
    ? 'Update ready to install'
    : isDownloading
      ? 'Downloading update'
      : 'Update available';

  const heroIcon: keyof typeof Ionicons.glyphMap = readyFileUri
    ? 'checkmark-circle-outline'
    : isDownloading
      ? 'cloud-download-outline'
      : 'sparkles-outline';

  const heroTone = readyFileUri ? c.success : c.primary;

  return (
    <AnimatedSheetModal
      visible={visible}
      onClose={handleClose}
      handleColor={c.borderAccent}
      sheetStyle={[
        styles.sheet,
        {
          backgroundColor: c.card,
          maxHeight: Math.round(windowHeight * 0.90),
          paddingBottom: Math.max(18, insets.bottom + 12),
        },
      ]}
    >
      <ModalHeader
        colors={c}
        title={heroTitle}
        subtitle={`v${info.currentVersion} → v${info.latestVersion}${size ? ` · ${size}` : ''}`}
        icon={heroIcon}
        onClose={handleClose}
      />

      <ScrollView
        showsVerticalScrollIndicator={false}
        bounces={false}
        contentContainerStyle={styles.scrollBody}
      >
        {/* Version hero strip */}
        <LinearGradient
          colors={[c.cardTotalBg, c.cardHover]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.versionBanner}
        >
          <View style={styles.versionPillRow}>
            <View style={[styles.versionChip, { backgroundColor: c.card }]}>
              <Text style={[styles.versionChipText, { color: c.textMuted }]} numeric>
                v{info.currentVersion}
              </Text>
            </View>
            <Ionicons name="arrow-forward" size={14} color={heroTone} />
            <View style={[styles.versionChip, { backgroundColor: heroTone }]}>
              <Text
                style={[
                  styles.versionChipText,
                  { color: readyFileUri ? c.onSuccess : c.onPrimary },
                ]}
                numeric
              >
                v{info.latestVersion}
              </Text>
            </View>
          </View>
          {size ? (
            <Text style={[styles.sizeTag, { color: c.textMuted }]} numeric>
              {size}
            </Text>
          ) : null}
        </LinearGradient>

        {/* Release Notes */}
        {info.releaseNotes && !isDownloading ? (
          <FormattedReleaseNotes
            rawNotes={info.releaseNotes}
            colors={c}
            maxHeight={Math.max(180, Math.round(windowHeight * 0.34))}
          />
        ) : null}

        {/* Permission readiness strip on Android */}
        {Platform.OS === 'android' && !canInstallPackages ? (
          <PressScale
            onPress={allowInstalls}
            haptic="light"
            scaleTo={0.98}
            style={[styles.permWarningBox, { backgroundColor: c.fillStrong }]}
            accessibilityLabel="Enable Install unknown apps"
          >
            <View style={[styles.permIconWrap, { backgroundColor: c.card }]}>
              <Ionicons name="lock-open-outline" size={16} color={primaryInk} />
            </View>
            <View style={styles.flexOne}>
              <Text style={[styles.permWarningTitle, { color: c.text }]}>
                Allow &quot;Install unknown apps&quot;
              </Text>
              <Text style={[styles.permWarningSub, { color: c.textMuted }]}>
                One-time permission so updates install directly in-app.
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={primaryInk} />
          </PressScale>
        ) : null}

        {/* State 1: Active Background Download with Live Speed, ETA & Progress */}
        {isDownloading ? (
          <View
            style={[styles.progressCard, { backgroundColor: c.inputBg }]}
            accessibilityLiveRegion="polite"
          >
            <View style={styles.progressHeader}>
              <SignaturePulseMark color={c.primary} accentColor={c.accent} size="md" />
              <View style={styles.flexOne}>
                <Text style={[styles.progressText, { color: c.text }]}>
                  {progressStageLabel}
                </Text>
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
              <View
                style={[
                  styles.barFill,
                  { width: `${Math.min(100, Math.max(6, percent))}%` },
                ]}
              >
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
              <AppButton
                colors={c}
                label="Run in background"
                variant="tonal"
                size="md"
                onPress={handleClose}
                style={styles.flexOne}
              />
              <AppButton
                colors={c}
                label="Cancel"
                variant="ghost"
                size="md"
                onPress={cancelDownload}
              />
            </View>
          </View>
        ) : readyFileUri ? (
          /* State 2: Download complete, prompt to install now or later */
          <View style={styles.actionSection}>
            <View style={[styles.readyCard, { backgroundColor: c.cardTotalBg }]}>
              <Ionicons name="checkmark-circle" size={18} color={successInk} />
              <View style={styles.flexOne}>
                <Text style={[styles.hint, { color: c.text }]}>
                  Verified and ready on your device
                </Text>
                {Platform.OS === 'android' ? (
                  <Text style={[styles.playProtectHint, { color: c.textMuted }]}>
                    {PLAY_PROTECT_GUIDANCE}
                  </Text>
                ) : null}
              </View>
            </View>

            {downloadError ? (
              <Text style={[styles.error, { color: dangerInk }]}>{downloadError}</Text>
            ) : null}

            <AppButton
              colors={c}
              label={canInstallPackages ? 'Install now' : 'Allow & install'}
              icon={canInstallPackages ? 'download-outline' : 'lock-open-outline'}
              variant="primary"
              size="lg"
              onPress={canInstallPackages ? installNow : allowInstalls}
            />
            <AppButton
              colors={c}
              label="Install later from notification"
              variant="tonal"
              size="md"
              onPress={installLater}
            />
          </View>
        ) : (
          /* State 3: Ready to initiate update */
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
              onPress={canInstallInApp ? startDownload : openReleasePage}
            />

            {downloadError ? (
              <View style={styles.fallbackLinks}>
                {canInstallInApp ? (
                  <AppButton
                    colors={c}
                    label="Download in browser"
                    variant="tonal"
                    size="sm"
                    onPress={downloadInBrowser}
                    style={styles.flexOne}
                  />
                ) : null}
                <AppButton
                  colors={c}
                  label="Release page"
                  variant="tonal"
                  size="sm"
                  onPress={openReleasePage}
                  style={styles.flexOne}
                />
              </View>
            ) : null}

            <AppButton
              colors={c}
              label="Later"
              variant="ghost"
              size="md"
              onPress={handleClose}
            />
          </View>
        )}

        {/* Auto-update daemon toggle */}
        {Platform.OS === 'android' ? (
          <View style={[styles.autoRow, { backgroundColor: c.inputBg }]}>
            <View style={styles.flexOne}>
              <Text style={[styles.autoTitle, { color: c.text }]}>
                Automatic updates
              </Text>
              <Text style={[styles.autoSub, { color: c.textMuted }]}>
                Check and download new releases in the background
              </Text>
            </View>
            <LuxurySwitch
              value={autoUpdateConfig.enabled}
              onValueChange={(v) => void setAutoUpdateEnabled(v)}
              colors={c}
              isLight={isLight}
              accessibilityLabel="Toggle automatic background updates"
            />
          </View>
        ) : null}
      </ScrollView>
    </AnimatedSheetModal>
  );
}

const styles = StyleSheet.create({
  sheet: {
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    paddingHorizontal: 18,
    paddingTop: 6,
  },
  scrollBody: {
    gap: 10,
    paddingBottom: 6,
  },
  flexOne: {
    flex: 1,
    minWidth: 0,
  },
  bold: {
    fontWeight: '700',
  },
  versionBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderRadius: radius.lg,
  },
  versionPillRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  versionChip: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  versionChipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  sizeTag: {
    fontSize: 12,
    fontWeight: '600',
  },
  guideCard: {
    borderRadius: radius.lg,
    padding: 14,
    gap: 12,
    marginBottom: 14,
  },
  guideItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  stepBadge: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  stepBadgeText: {
    fontSize: 11.5,
    fontWeight: '800',
  },
  guideStep: {
    flex: 1,
    fontSize: 13,
    lineHeight: 19,
  },
  stackActions: {
    gap: 8,
  },
  permWarningBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: radius.lg,
  },
  permIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  permWarningTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  permWarningSub: {
    fontSize: 11.5,
    lineHeight: 15.5,
    marginTop: 1,
  },
  progressCard: {
    borderRadius: radius.lg,
    padding: 14,
    gap: 12,
  },
  progressHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  progressText: {
    fontSize: 14,
    fontWeight: '700',
  },
  progressSub: {
    fontSize: 12,
    marginTop: 2,
  },
  barTrack: {
    alignSelf: 'stretch',
    height: 8,
    borderRadius: radius.pill,
    overflow: 'hidden',
  },
  barFill: {
    height: 8,
    borderRadius: radius.pill,
    overflow: 'hidden',
  },
  telemetryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  telemetryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.pill,
  },
  telemetryText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  bgNotice: {
    fontSize: 11.5,
    lineHeight: 16,
  },
  bgActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  actionSection: {
    gap: 8,
  },
  readyCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: 12,
    borderRadius: radius.lg,
  },
  hint: {
    fontSize: 13.5,
    lineHeight: 19,
    fontWeight: '700',
  },
  playProtectHint: {
    fontSize: 11.5,
    lineHeight: 16,
    marginTop: 3,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: radius.md,
  },
  error: {
    fontSize: 12.5,
    lineHeight: 17,
    textAlign: 'center',
    marginBottom: 4,
    fontWeight: '600',
  },
  fallbackLinks: {
    flexDirection: 'row',
    gap: 8,
  },
  autoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: radius.lg,
    marginTop: 2,
  },
  autoTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  autoSub: {
    fontSize: 11.5,
    lineHeight: 15.5,
    marginTop: 1,
  },
});
