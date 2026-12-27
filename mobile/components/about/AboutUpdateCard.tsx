/**
 * @file AboutUpdateCard.tsx
 * @description Release status, live GitHub update check, release notes preview,
 * and APK download progress card for AboutModal.
 */

import React from 'react';
import { View, TouchableOpacity, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText as Text } from '../primitives/ThemedText';
import { ThemeColors } from '../../constants/theme';
import { FormattedReleaseNotes } from '../release-notes/FormattedReleaseNotes';
import {
  AppReleaseInfo,
  DISPLAY_VERSION,
  DownloadProgress,
  formatDownloadEta,
  formatDownloadSpeed,
} from '../../services/appUpdate';
import { AppButton, SignaturePulseMark } from '../ui';
import { aboutModalStyles as styles } from './aboutModalStyles';

export interface AboutUpdateCardProps {
  colors: ThemeColors;
  primaryInk: string;
  updateInfo: AppReleaseInfo | null;
  checkingUpdate: boolean;
  downloading: boolean;
  downloadProgress: DownloadProgress | null;
  downloadError: string | null;
  onCheckUpdate: () => void;
  onDownloadAndInstall: () => void;
  onOpenRelease: () => void;
}

export const AboutUpdateCard: React.FC<AboutUpdateCardProps> = ({
  colors: c,
  primaryInk,
  updateInfo,
  checkingUpdate,
  downloading,
  downloadProgress,
  downloadError,
  onCheckUpdate,
  onDownloadAndInstall,
  onOpenRelease,
}) => {
  const apkSizeText = updateInfo?.apkSize
    ? `${(updateInfo.apkSize / (1024 * 1024)).toFixed(1)} MB`
    : null;

  return (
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
            onPress={onCheckUpdate}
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
              onPress={onDownloadAndInstall}
              style={styles.updateActionBtn}
            />
          )}

          <TouchableOpacity
            activeOpacity={0.7}
            onPress={onOpenRelease}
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
              onPress={onCheckUpdate}
              style={styles.checkNowBtn}
            />
          )}
        </View>
      )}
    </View>
  );
};
