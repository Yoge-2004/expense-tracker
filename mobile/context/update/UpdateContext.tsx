/**
 * @file UpdateContext.tsx
 * @description Knows whether a newer version of the app has been published and manages
 * the update lifecycle, including non-aborting background downloading, resume capability,
 * and user-controlled "Install Now" or "Install Later (on app exit)" options.
 */
import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import UpdatePrompt from '../../components/update/UpdatePrompt';
import {
  AppReleaseInfo,
  AutoUpdateConfig,
  DEFAULT_AUTO_UPDATE_CONFIG,
  DownloadProgress,
  canRequestPackageInstalls,
  cancelActiveUpdateDownload,
  downloadUpdateApk,
  installDownloadedApk,
  openInstallPermissionSettings,
  setAutoUpdateConfig,
  setInitialInstallOnboardingDone,
} from '../../services/appUpdate';
import { useUpdateLifecycle } from './useUpdateLifecycle';

export interface UpdateContextValue {
  /** Details of the newer version, or null when the app is up to date (or nothing is known yet). */
  info: AppReleaseInfo | null;
  hasUpdate: boolean;
  openPrompt: () => void;
  closePrompt: () => void;
  isDownloading: boolean;
  downloadProgress: DownloadProgress | null;
  downloadError: string | null;
  readyFileUri: string | null;
  canInstallPackages: boolean;
  installSetupVisible: boolean;
  autoUpdateConfig: AutoUpdateConfig;
  startDownload: () => Promise<void>;
  cancelDownload: () => void;
  installNow: () => Promise<void>;
  installLater: () => void;
  dismissError: () => void;
  openUnknownAppsSettings: () => Promise<void>;
  dismissInstallSetup: () => void;
  setAutoUpdateEnabled: (enabled: boolean) => Promise<void>;
  setAutoUpdateWifiOnly: (wifiOnly: boolean) => Promise<void>;
}

const UpdateContext = createContext<UpdateContextValue>({
  info: null,
  hasUpdate: false,
  openPrompt: () => undefined,
  closePrompt: () => undefined,
  isDownloading: false,
  downloadProgress: null,
  downloadError: null,
  readyFileUri: null,
  canInstallPackages: true,
  installSetupVisible: false,
  autoUpdateConfig: DEFAULT_AUTO_UPDATE_CONFIG,
  startDownload: async () => undefined,
  cancelDownload: () => undefined,
  installNow: async () => undefined,
  installLater: () => undefined,
  dismissError: () => undefined,
  openUnknownAppsSettings: async () => undefined,
  dismissInstallSetup: () => undefined,
  setAutoUpdateEnabled: async () => undefined,
  setAutoUpdateWifiOnly: async () => undefined,
});

export const useUpdate = (): UpdateContextValue => useContext(UpdateContext);

/** Context provider managing background app-update checks, download progress, and release metadata. */
export function UpdateProvider({ children }: { children: React.ReactNode }) {
  const [info, setInfo] = useState<AppReleaseInfo | null>(null);
  const [promptVisible, setPromptVisible] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState<DownloadProgress | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [readyFileUri, setReadyFileUri] = useState<string | null>(null);
  const [canInstallPackages, setCanInstallPackages] = useState<boolean>(() => canRequestPackageInstalls());
  const [installSetupVisible, setInstallSetupVisible] = useState(false);
  const [autoUpdateConfig, setAutoUpdateConfigState] = useState<AutoUpdateConfig>(DEFAULT_AUTO_UPDATE_CONFIG);

  useUpdateLifecycle({
    info,
    autoUpdateConfig,
    setInfo,
    setPromptVisible,
    setIsDownloading,
    setDownloadProgress,
    setDownloadError,
    setReadyFileUri,
    setCanInstallPackages,
    setInstallSetupVisible,
    setAutoUpdateConfigState,
  });

  const openPrompt = useCallback(() => setPromptVisible(true), []);
  const closePrompt = useCallback(() => setPromptVisible(false), []);

  const dismissInstallSetup = useCallback(() => {
    setInstallSetupVisible(false);
    void setInitialInstallOnboardingDone(true);
  }, []);

  const openUnknownAppsSettings = useCallback(async (): Promise<void> => {
    await setInitialInstallOnboardingDone(true);
    await openInstallPermissionSettings();
  }, []);

  const startDownload = useCallback(async (): Promise<void> => {
    if (!info?.apkDownloadUrl) return;
    setIsDownloading(true);
    setDownloadError(null);
    setDownloadProgress({
      downloadedBytes: 0,
      totalBytes: info.apkSize || 0,
      percent: 0,
      bytesPerSecond: null,
      etaSeconds: null,
      stage: 'connecting',
    });
    try {
      const localFile = await downloadUpdateApk(
        info.apkDownloadUrl,
        (progress) => setDownloadProgress(progress),
        info.apkSize,
        info.latestVersion
      );
      setReadyFileUri(localFile);
      setIsDownloading(false);
      setPromptVisible(true);
    } catch (e: unknown) {
      setDownloadError(e instanceof Error ? e.message : 'The download did not finish.');
      setIsDownloading(false);
    }
  }, [info]);

  const cancelDownload = useCallback((): void => {
    cancelActiveUpdateDownload();
    setIsDownloading(false);
    setDownloadProgress(null);
  }, []);

  const installNow = useCallback(async (): Promise<void> => {
    if (!readyFileUri) return;
    setDownloadError(null);
    try {
      await installDownloadedApk(readyFileUri, info?.apkSize);
    } catch (e: unknown) {
      setCanInstallPackages(canRequestPackageInstalls());
      setDownloadError(e instanceof Error ? e.message : 'Could not launch package installer.');
    }
  }, [readyFileUri, info]);

  const installLater = useCallback((): void => setPromptVisible(false), []);
  const dismissError = useCallback((): void => setDownloadError(null), []);

  const updateEnabled = useCallback(async (enabled: boolean): Promise<void> => {
    const next = await setAutoUpdateConfig({ enabled });
    setAutoUpdateConfigState(next);
  }, []);

  const updateWifiOnly = useCallback(async (wifiOnly: boolean): Promise<void> => {
    const next = await setAutoUpdateConfig({ wifiOnly });
    setAutoUpdateConfigState(next);
  }, []);

  const value = useMemo<UpdateContextValue>(
    () => ({
      info,
      hasUpdate: !!info,
      openPrompt,
      closePrompt,
      isDownloading,
      downloadProgress,
      downloadError,
      readyFileUri,
      canInstallPackages,
      installSetupVisible,
      autoUpdateConfig,
      startDownload,
      cancelDownload,
      installNow,
      installLater,
      dismissError,
      openUnknownAppsSettings,
      dismissInstallSetup,
      setAutoUpdateEnabled: updateEnabled,
      setAutoUpdateWifiOnly: updateWifiOnly,
    }),
    [
      info,
      openPrompt,
      closePrompt,
      isDownloading,
      downloadProgress,
      downloadError,
      readyFileUri,
      canInstallPackages,
      installSetupVisible,
      autoUpdateConfig,
      startDownload,
      cancelDownload,
      installNow,
      installLater,
      dismissError,
      openUnknownAppsSettings,
      dismissInstallSetup,
      updateEnabled,
      updateWifiOnly,
    ]
  );

  return (
    <UpdateContext.Provider value={value}>
      {children}
      <UpdatePrompt
        visible={(promptVisible && !!info) || installSetupVisible}
        info={info}
        setupOnly={installSetupVisible && !info}
        onClose={installSetupVisible && !info ? dismissInstallSetup : closePrompt}
      />
    </UpdateContext.Provider>
  );
}
