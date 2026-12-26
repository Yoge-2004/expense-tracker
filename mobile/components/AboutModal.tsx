/**
 * @file AboutModal.tsx
 * @description In-app bottom sheet detailing ExpenseTracker architecture, version,
 * live GitHub releases update checking, and in-app APK downloading/installation.
 */

import React, { useState, useEffect } from 'react';
import {
  StyleSheet,
  View,
  ScrollView,
  TouchableOpacity,
  useWindowDimensions,
  Linking,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import Constants from 'expo-constants';
import { ThemedText as Text } from './ThemedText';
import { useAuth } from '../context/AuthContext';
import { Colors, ensureColorContrast } from '../constants/theme';
import { FormattedReleaseNotes } from './FormattedReleaseNotes';
import { fetchSystemArchitecture, SystemArchitectureSpec } from '../services/api';
import {
  checkForAppUpdate,
  AppReleaseInfo,
  DISPLAY_VERSION,
  downloadAndInstallApk,
  isTrustedGitHubUpdateUrl,
  DownloadProgress,
  formatDownloadEta,
  formatDownloadSpeed,
} from '../services/appUpdate';
import { AnimatedSheetModal, AppButton, ModalHeader, SignaturePulseMark } from './ui';

interface AboutModalProps {
  visible: boolean;
  onClose: () => void;
}

export const AboutModal: React.FC<AboutModalProps> = ({ visible, onClose }) => {
  const { theme, themeColors } = useAuth();
  const c = themeColors || Colors[theme];
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();

  const [updateInfo, setUpdateInfo] = useState<AppReleaseInfo | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [archSpec, setArchSpec] = useState<SystemArchitectureSpec>({
    springBootVersion: '4.2.1',
    javaVersion: '27',
    javaMajor: '27',
    backendStack: 'Spring Boot 4.2.1 (Java 27)',
    apachePoiVersion: '6.0.0',
    virtualThreads: true,
  });
  const [downloading, setDownloading] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState<DownloadProgress | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const checkUpdate = async () => {
    setCheckingUpdate(true);
    setDownloadError(null);
    try {
      const info = await checkForAppUpdate();
      setUpdateInfo(info);
    } catch {
      // Keep silent on network error
    } finally {
      setCheckingUpdate(false);
    }
  };

  const [prevVisible, setPrevVisible] = useState(visible);
  if (prevVisible !== visible) {
    setPrevVisible(visible);
    if (visible) {
      setCheckingUpdate(true);
    }
  }

  useEffect(() => {
    let active = true;
    if (visible) {
      fetchSystemArchitecture()
        .then((spec) => {
          if (active) setArchSpec(spec);
        })
        .catch(() => {});

      checkForAppUpdate()
        .then((info) => {
          if (active) setUpdateInfo(info);
        })
        .catch(() => {})
        .finally(() => {
          if (active) setCheckingUpdate(false);
        });
    }
    return () => {
      active = false;
    };
  }, [visible]);

  const handleOpenRelease = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    if (isTrustedGitHubUpdateUrl(updateInfo?.releaseUrl)) {
      Linking.openURL(updateInfo!.releaseUrl).catch(() => {});
    }
  };

  const handleDownloadAndInstall = async () => {
    if (!updateInfo?.apkDownloadUrl) {
      handleOpenRelease();
      return;
    }
    setDownloading(true);
    setDownloadError(null);
    setDownloadProgress({ percent: 0, downloadedBytes: 0, totalBytes: updateInfo.apkSize || 0 });
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});

    try {
      await downloadAndInstallApk(updateInfo.apkDownloadUrl, (p) => {
        setDownloadProgress(p);
      }, updateInfo.apkSize);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Download failed';
      setDownloadError(msg);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    } finally {
      setDownloading(false);
    }
  };

  const rnConst = Platform.constants as { reactNativeVersion?: { major?: number; minor?: number } } | undefined;
  const rnVersion = rnConst?.reactNativeVersion?.major !== undefined
    ? `${rnConst.reactNativeVersion.major}.${rnConst.reactNativeVersion.minor}`
    : (archSpec.mobileStack?.match(/React Native ([\d.]+)/)?.[1] || '0.88');
  const expoSdk = Constants.expoConfig?.sdkVersion?.split('.')[0] || '58';
  const reactVer = React.version ? React.version.split('.').slice(0, 2).join('.') : '19.3';
  const dynamicMobileStack = `React Native ${rnVersion} (Expo SDK ${expoSdk} · React ${reactVer})`;

  const apkSizeText = updateInfo?.apkSize
    ? `${(updateInfo.apkSize / (1024 * 1024)).toFixed(1)} MB`
    : null;
  const primaryInk = ensureColorContrast(c.primary, c.inputBg, 4.5);

  return (
    <AnimatedSheetModal
      visible={visible}
      onClose={onClose}
      handleColor={c.textMuted + '40'}
      sheetStyle={[
        styles.sheet,
        {
          backgroundColor: c.surface,
          maxHeight: height * 0.88,
          paddingBottom: Math.max(16, insets.bottom),
        },
      ]}
    >
      <View style={styles.headerWrap}>
        <ModalHeader
          colors={c}
          title="About"
          subtitle={`ExpenseTracker · ${DISPLAY_VERSION}`}
          icon="wallet-outline"
          onClose={onClose}
          closeLabel="Close about modal"
        />
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
        <View style={[styles.heroSection, { backgroundColor: c.cardTotalBg }]}>
          <View style={[styles.logoIconBox, { backgroundColor: c.surface }]}>
            <Ionicons name="wallet-outline" size={28} color={primaryInk} />
          </View>
          <Text display style={[styles.appTitle, { color: c.text }]}>ExpenseTracker</Text>
          <Text style={[styles.tagline, { color: c.textMuted }]}>
            Private personal financial command center focused on clarity, control, and speed.
          </Text>
        </View>

        <View style={[styles.updateCard, { backgroundColor: c.inputBg }]}>
          <View style={styles.updateCardHeader}>
            <View style={styles.updateHeaderLeft}>
              <Ionicons
                name={updateInfo?.hasUpdate ? 'cloud-download-outline' : 'shield-checkmark-outline'}
                size={20}
                color={updateInfo?.hasUpdate ? primaryInk : c.success}
              />
              <Text style={[styles.updateTitle, { color: c.text }]}>
                {updateInfo?.hasUpdate ? 'Update available' : 'Release status'}
              </Text>
            </View>
            {checkingUpdate ? (
              <SignaturePulseMark color={primaryInk} accentColor={c.accent} size="sm" />
            ) : (
              <TouchableOpacity
                onPress={() => void checkUpdate()}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                style={styles.refreshBtn}
                accessibilityLabel="Check for updates"
              >
                <Ionicons name="refresh" size={16} color={c.textMuted} />
              </TouchableOpacity>
            )}
          </View>

          {updateInfo?.hasUpdate ? (
            <View style={styles.updateBody}>
              <Text style={[styles.updateSub, { color: c.text }]}>
                Version {updateInfo.latestVersion} is ready to install.
              </Text>
              {!!updateInfo.releaseName && updateInfo.releaseName !== updateInfo.latestVersion && (
                <Text style={[styles.releaseName, { color: primaryInk }]}>
                  {updateInfo.releaseName}
                </Text>
              )}

              {!!updateInfo.releaseNotes && (
                <FormattedReleaseNotes
                  rawNotes={updateInfo.releaseNotes}
                  colors={c}
                  maxHeight={160}
                  compact
                />
              )}

              {downloading || downloadProgress ? (
                <View style={styles.downloadProgressWrap}>
                  <View style={styles.downloadMetaRow}>
                    <Text style={[styles.downloadStageText, { color: c.text }]}>
                      {downloadProgress?.percent === 100
                        ? 'Opening installer...'
                        : 'Downloading APK...'}
                    </Text>
                    <Text numeric style={[styles.downloadPctText, { color: primaryInk }]}>
                      {downloadProgress?.percent || 0}%
                    </Text>
                  </View>
                  <View style={[styles.progressTrack, { backgroundColor: c.surface }]}>
                    <View
                      style={[
                        styles.progressFill,
                        {
                          width: `${Math.min(100, Math.max(5, downloadProgress?.percent || 0))}%`,
                          backgroundColor: downloadProgress?.percent === 100 ? c.success : c.primary,
                        },
                      ]}
                    />
                  </View>
                  <Text numeric style={[styles.downloadBytesText, { color: c.textMuted }]}>
                    {[
                      downloadProgress?.totalBytes
                        ? `${(downloadProgress.downloadedBytes / (1024 * 1024)).toFixed(1)} MB / ${(downloadProgress.totalBytes / (1024 * 1024)).toFixed(1)} MB`
                        : `${((downloadProgress?.downloadedBytes || 0) / (1024 * 1024)).toFixed(1)} MB downloaded`,
                      formatDownloadSpeed(downloadProgress?.bytesPerSecond),
                      formatDownloadEta(downloadProgress?.etaSeconds),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                </View>
              ) : null}

              {downloadError ? (
                <View style={styles.errorBox}>
                  <Ionicons name="alert-circle" size={16} color={c.danger} />
                  <Text style={[styles.errorText, { color: c.danger }]}>{downloadError}</Text>
                </View>
              ) : null}

              {!downloading && (
                <AppButton
                  colors={c}
                  label={
                    Platform.OS === 'android'
                      ? `Download & install${apkSizeText ? ` (${apkSizeText})` : ''}`
                      : 'Download update'
                  }
                  icon={Platform.OS === 'android' ? 'arrow-down-circle-outline' : 'cloud-download-outline'}
                  variant="primary"
                  size="md"
                  onPress={() => void handleDownloadAndInstall()}
                  style={styles.updateActionBtn}
                />
              )}

              <TouchableOpacity
                activeOpacity={0.7}
                onPress={handleOpenRelease}
                style={styles.githubLinkBtn}
              >
                <Ionicons name="logo-github" size={14} color={c.textMuted} />
                <Text style={[styles.githubLinkText, { color: c.textMuted }]}>
                  View release notes on GitHub
                </Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={styles.updateBody}>
              <Text style={[styles.updateSub, { color: c.textMuted }]}>
                {checkingUpdate
                  ? 'Checking GitHub releases...'
                  : `You are running ${DISPLAY_VERSION}.`}
              </Text>
              {!checkingUpdate && (
                <AppButton
                  colors={c}
                  label="Check for updates"
                  icon="refresh-outline"
                  variant="tonal"
                  size="sm"
                  onPress={() => void checkUpdate()}
                  style={styles.checkNowBtn}
                />
              )}
            </View>
          )}
        </View>

        <View style={styles.pillarsGrid}>
          {(
            [
              { icon: 'lock-closed-outline', tint: primaryInk, title: 'Private ledger', desc: 'Your financial data stays yours with no ad pixels or third-party tracking.' },
              { icon: 'sparkles-outline', tint: c.accent, title: 'Tactile interface', desc: 'UI-thread Reanimated 4 motion, haptics, and dynamic theme palettes.' },
              { icon: 'stats-chart-outline', tint: c.success, title: 'Structured reporting', desc: 'Multi-sheet Excel workbooks with formulas, AutoFilters, and PDF statements.' },
              { icon: 'sync-outline', tint: primaryInk, title: 'Background sync', desc: 'Offline caching, foreground daemons, and Android JobScheduler retries.' },
            ] as const
          ).map((pillar) => (
            <View key={pillar.title} style={[styles.pillarBox, { backgroundColor: c.inputBg }]}>
              <View style={styles.pillarTitleRow}>
                <Ionicons name={pillar.icon} size={16} color={pillar.tint} />
                <Text style={[styles.pillarTitle, { color: c.text }]}>{pillar.title}</Text>
              </View>
              <Text style={[styles.pillarDesc, { color: c.textMuted }]}>{pillar.desc}</Text>
            </View>
          ))}
        </View>

        <View style={[styles.techCard, { backgroundColor: c.inputBg }]}>
          <Text style={[styles.techTitle, { color: c.text }]}>Architecture</Text>
          <Text style={[styles.techSub, { color: c.textMuted }]}>
            {`${archSpec.backendStack} · ${dynamicMobileStack} · TypeScript · Apache POI ${archSpec.apachePoiVersion} · Tesseract OCR`}
          </Text>
        </View>
      </ScrollView>

      <View style={[styles.footer, { borderTopColor: c.border }]}>
        <AppButton
          colors={c}
          label="Close"
          variant="ghost"
          size="md"
          onPress={onClose}
        />
      </View>
    </AnimatedSheetModal>
  );
};

const styles = StyleSheet.create({
  sheet: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    maxWidth: 540,
    overflow: 'hidden',
  },
  headerWrap: {
    paddingHorizontal: 20,
    paddingTop: 10,
  },
  scroll: {
    paddingHorizontal: 20,
    paddingTop: 4,
    paddingBottom: 16,
    gap: 12,
  },
  heroSection: {
    alignItems: 'center',
    borderRadius: 20,
    padding: 18,
  },
  logoIconBox: {
    width: 54,
    height: 54,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 10,
  },
  appTitle: {
    fontSize: 22,
    letterSpacing: -0.4,
    marginBottom: 4,
  },
  tagline: {
    fontSize: 12.5,
    lineHeight: 18,
    textAlign: 'center',
  },
  updateCard: {
    borderRadius: 18,
    padding: 14,
  },
  updateCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  updateHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  updateTitle: {
    fontSize: 14,
    fontWeight: '600',
  },
  refreshBtn: {
    padding: 4,
  },
  updateBody: {
    marginTop: 8,
  },
  updateSub: {
    fontSize: 12.5,
    lineHeight: 17,
  },
  releaseName: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 4,
  },
  downloadProgressWrap: {
    marginTop: 10,
    marginBottom: 6,
  },
  downloadMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  downloadStageText: {
    fontSize: 12,
    fontWeight: '600',
  },
  downloadPctText: {
    fontSize: 12,
    fontWeight: '700',
  },
  progressTrack: {
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
    marginBottom: 4,
  },
  progressFill: {
    height: '100%',
    borderRadius: 3,
  },
  downloadBytesText: {
    fontSize: 10.5,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 8,
  },
  errorText: {
    fontSize: 11.5,
  },
  updateActionBtn: {
    marginTop: 12,
  },
  githubLinkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    marginTop: 4,
  },
  githubLinkText: {
    fontSize: 11.5,
    textDecorationLine: 'underline',
  },
  checkNowBtn: {
    alignSelf: 'flex-start',
    marginTop: 10,
  },
  pillarsGrid: {
    gap: 10,
  },
  pillarBox: {
    borderRadius: 16,
    padding: 13,
  },
  pillarTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  pillarTitle: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  pillarDesc: {
    fontSize: 12,
    lineHeight: 17,
  },
  techCard: {
    borderRadius: 16,
    padding: 13,
  },
  techTitle: {
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 4,
  },
  techSub: {
    fontSize: 11.5,
    lineHeight: 16,
  },
  footer: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 12,
    paddingHorizontal: 20,
  },
});
