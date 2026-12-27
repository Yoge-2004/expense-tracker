/**
 * @file AboutModal.tsx
 * @description In-app bottom sheet detailing ExpenseTracker architecture, version,
 * live GitHub releases update checking, and in-app APK downloading/installation.
 */

import React, { useState, useEffect } from 'react';
import { View, ScrollView, useWindowDimensions, Linking, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import Constants from 'expo-constants';
import { ThemedText as Text } from '../primitives/ThemedText';
import { useAuth } from '../../context/auth/AuthContext';
import { Colors, ensureColorContrast } from '../../constants/theme';
import { fetchSystemArchitecture, SystemArchitectureSpec } from '../../services/api';
import {
  checkForAppUpdate,
  AppReleaseInfo,
  DISPLAY_VERSION,
  downloadAndInstallApk,
  isTrustedGitHubUpdateUrl,
  DownloadProgress,
} from '../../services/appUpdate';
import { AnimatedSheetModal, AppButton, ModalHeader } from '../ui';
import { AboutUpdateCard } from './AboutUpdateCard';
import { aboutModalStyles as styles } from './aboutModalStyles';

interface AboutModalProps {
  visible: boolean;
  onClose: () => void;
}

const DEFAULT_ARCH_SPEC: SystemArchitectureSpec = {
  springBootVersion: '4.2.1',
  javaVersion: '27',
  javaMajor: '27',
  backendStack: 'Spring Boot 4.2.1 (Java 27)',
  apachePoiVersion: '6.0.0',
  virtualThreads: true,
};

export const AboutModal: React.FC<AboutModalProps> = ({ visible, onClose }) => {
  const { theme, themeColors } = useAuth();
  const c = themeColors || Colors[theme];
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();

  const [updateInfo, setUpdateInfo] = useState<AppReleaseInfo | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [archSpec, setArchSpec] = useState<SystemArchitectureSpec>(DEFAULT_ARCH_SPEC);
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
    if (visible) setCheckingUpdate(true);
  }

  useEffect(() => {
    let active = true;
    if (visible) {
      fetchSystemArchitecture()
        .then((spec) => { if (active) setArchSpec(spec); })
        .catch(() => {});

      checkForAppUpdate()
        .then((info) => { if (active) setUpdateInfo(info); })
        .catch(() => {})
        .finally(() => { if (active) setCheckingUpdate(false); });
    }
    return () => { active = false; };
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
    : (archSpec.mobileStack?.match(/React Native ([\d.]+)/)?.[1] || '0.89');
  const expoSdk = Constants.expoConfig?.sdkVersion?.split('.')[0] || '59';
  const reactVer = React.version ? React.version.split('.').slice(0, 2).join('.') : '19.3';
  const dynamicMobileStack = `React Native ${rnVersion} (Expo SDK ${expoSdk} · React ${reactVer})`;
  const primaryInk = ensureColorContrast(c.primary, c.inputBg, 4.5);

  const pillars = [
    { icon: 'lock-closed-outline', tint: primaryInk, title: 'Private ledger', desc: 'Your financial data stays yours with no ad pixels or third-party tracking.' },
    { icon: 'sparkles-outline', tint: c.accent, title: 'Tactile interface', desc: 'UI-thread Reanimated 4 motion, haptics, and dynamic theme palettes.' },
    { icon: 'stats-chart-outline', tint: c.success, title: 'Structured reporting', desc: 'Multi-sheet Excel workbooks with formulas, AutoFilters, and PDF statements.' },
    { icon: 'sync-outline', tint: primaryInk, title: 'Background sync', desc: 'Offline caching, foreground daemons, and Android JobScheduler retries.' },
  ] as const;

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

        <AboutUpdateCard
          colors={c}
          primaryInk={primaryInk}
          updateInfo={updateInfo}
          checkingUpdate={checkingUpdate}
          downloading={downloading}
          downloadProgress={downloadProgress}
          downloadError={downloadError}
          onCheckUpdate={() => void checkUpdate()}
          onDownloadAndInstall={() => void handleDownloadAndInstall()}
          onOpenRelease={handleOpenRelease}
        />

        <View style={styles.pillarsGrid}>
          {pillars.map((pillar) => (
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
        <AppButton colors={c} label="Close" variant="ghost" size="md" onPress={onClose} />
      </View>
    </AnimatedSheetModal>
  );
};
