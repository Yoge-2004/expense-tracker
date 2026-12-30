/**
 * @file UpdatePrompt.tsx
 * @description Standardized release-update sheet using AnimatedSheetModal, ModalHeader,
 * AppButton, LuxurySwitch, and layered accent-tinted surfaces.
 */
import React, { useEffect } from 'react';
import { Linking, Platform, ScrollView, useWindowDimensions, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ThemedText as Text } from '../primitives/ThemedText';
import { FormattedReleaseNotes } from '../release-notes/FormattedReleaseNotes';
import { AnimatedSheetModal, LuxurySwitch, ModalHeader, PressScale } from '../ui';
import { Colors, ensureColorContrast } from '../../constants/theme';
import { useAuth } from '../../context/auth/AuthContext';
import { useUpdate } from '../../context/update/UpdateContext';
import {
  AppReleaseInfo,
  formatDownloadEta,
  formatDownloadSpeed, formatVersionLabel,
  isTrustedGitHubUpdateUrl,
  warmUpDownload,
} from '../../services/appUpdate';
import { updatePromptStyles as styles } from './updatePromptStyles';
import { UpdateSetupSheet } from './UpdateSetupSheet';
import { UpdateDownloadStateCard } from './UpdateDownloadStateCard';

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
    isDownloading, downloadProgress, downloadError, readyFileUri,
    canInstallPackages, autoUpdateConfig, startDownload, cancelDownload,
    installNow, installLater, dismissError, openUnknownAppsSettings, setAutoUpdateEnabled,
  } = useUpdate();

  const handleClose = () => {
    dismissError();
    onClose();
  };

  const apkUrl = info?.apkDownloadUrl;
  useEffect(() => {
    if (visible && apkUrl && Platform.OS === 'android') warmUpDownload(apkUrl);
  }, [visible, apkUrl]);

  const primaryInk = ensureColorContrast(c.primary, c.card, 4.5);
  const successInk = ensureColorContrast(c.success, c.card, 4.5);
  const dangerInk = ensureColorContrast(c.danger, c.card, 4.5);

  if (setupOnly && !info) {
    return (
      <UpdateSetupSheet
        visible={visible}
        colors={c}
        primaryInk={primaryInk}
        bottomInset={insets.bottom}
        onClose={handleClose}
        onAllowUnknownApps={() => void openUnknownAppsSettings()}
      />
    );
  }

  if (!info) return null;

  const canInstallInApp = Platform.OS === 'android' && !!info.apkDownloadUrl;
  const size = formatSize(info.apkSize);
  const percent = downloadProgress?.percent || 0;
  const bytesDone = downloadProgress?.downloadedBytes || 0;
  const bytesTotal = downloadProgress?.totalBytes || info.apkSize || 0;
  const speedText = formatDownloadSpeed(downloadProgress?.bytesPerSecond);
  const etaText = formatDownloadEta(downloadProgress?.etaSeconds);
  const stage = downloadProgress?.stage || '';

  const openReleasePage = () => {
    if (isTrustedGitHubUpdateUrl(info.releaseUrl)) Linking.openURL(info.releaseUrl).catch(() => undefined);
    handleClose();
  };

  const allowInstalls = () => { openUnknownAppsSettings().catch(() => undefined); };

  const downloadInBrowser = () => {
    if (isTrustedGitHubUpdateUrl(info.apkDownloadUrl)) Linking.openURL(info.apkDownloadUrl!).catch(() => undefined);
  };

  const progressStageLabel = stage.startsWith('retrying')
    ? `Resuming connection · ${Math.round(percent)}%`
    : bytesDone > 0
      ? `Downloading · ${Math.round(percent)}%`
      : 'Connecting to GitHub CDN…';

  const heroTitle = readyFileUri ? 'Update ready to install' : isDownloading ? 'Downloading update' : 'Update available';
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
        subtitle={`${formatVersionLabel(info.currentVersion)} → ${formatVersionLabel(info.latestVersion)}${size ? ` · ${size}` : ''}`}
        icon={heroIcon}
        onClose={handleClose}
      />

      <ScrollView showsVerticalScrollIndicator={false} bounces={false} contentContainerStyle={styles.scrollBody}>
        <LinearGradient colors={[c.cardTotalBg, c.cardHover]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.versionBanner}>
          <View style={styles.versionPillRow}>
            <View style={[styles.versionChip, { backgroundColor: c.card }]}>
              <Text style={[styles.versionChipText, { color: c.textMuted }]} numeric>{formatVersionLabel(info.currentVersion)}</Text>
            </View>
            <Ionicons name="arrow-forward" size={14} color={heroTone} />
            <View style={[styles.versionChip, { backgroundColor: heroTone }]}>
              <Text style={[styles.versionChipText, { color: readyFileUri ? c.onSuccess : c.onPrimary }]} numeric>
                {formatVersionLabel(info.latestVersion)}
              </Text>
            </View>
          </View>
          {size ? <Text style={[styles.sizeTag, { color: c.textMuted }]} numeric>{size}</Text> : null}
        </LinearGradient>

        {info.releaseNotes && !isDownloading ? (
          <FormattedReleaseNotes
            rawNotes={info.releaseNotes}
            colors={c}
            maxHeight={Math.max(180, Math.round(windowHeight * 0.34))}
          />
        ) : null}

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
              <Text style={[styles.permWarningTitle, { color: c.text }]}>Allow &quot;Install unknown apps&quot;</Text>
              <Text style={[styles.permWarningSub, { color: c.textMuted }]}>
                One-time permission so updates install directly in-app.
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={primaryInk} />
          </PressScale>
        ) : null}

        <UpdateDownloadStateCard
          colors={c}
          primaryInk={primaryInk}
          successInk={successInk}
          dangerInk={dangerInk}
          isDownloading={isDownloading}
          readyFileUri={readyFileUri}
          canInstallInApp={canInstallInApp}
          canInstallPackages={canInstallPackages}
          downloadError={downloadError}
          percent={percent}
          bytesDone={bytesDone}
          bytesTotal={bytesTotal}
          speedText={speedText}
          etaText={etaText}
          progressStageLabel={progressStageLabel}
          onStartDownload={startDownload}
          onCancelDownload={cancelDownload}
          onInstallNow={installNow}
          onInstallLater={installLater}
          onAllowInstalls={allowInstalls}
          onOpenReleasePage={openReleasePage}
          onDownloadInBrowser={downloadInBrowser}
          onClose={handleClose}
        />

        {Platform.OS === 'android' ? (
          <View style={[styles.autoRow, { backgroundColor: c.inputBg }]}>
            <View style={styles.flexOne}>
              <Text style={[styles.autoTitle, { color: c.text }]}>Automatic updates</Text>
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
