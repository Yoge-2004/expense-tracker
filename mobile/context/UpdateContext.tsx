/**
 * @file UpdateContext.tsx
 * @description Knows whether a newer version of the app has been published and manages
 * the update lifecycle, including non-aborting background downloading, resume capability,
 * and user-controlled "Install Now" or "Install Later (on app exit)" options.
 */

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import UpdatePrompt from '../components/UpdatePrompt';
import {
  AppReleaseInfo,
  AutoUpdateConfig,
  CURRENT_APP_VERSION,
  DEFAULT_AUTO_UPDATE_CONFIG,
  canRequestPackageInstalls,
  cancelActiveUpdateDownload,
  checkExistingCompleteApk,
  checkForAppUpdate,
  downloadUpdateApk,
  getAutoUpdateConfig,
  getInitialInstallOnboardingDone,
  installDownloadedApk,
  loadCachedUpdate,
  openInstallPermissionSettings,
  refreshReadyInstallNotification,
  saveCachedUpdate,
  setAutoUpdateConfig,
  setInitialInstallOnboardingDone,
  subscribeNativeAutoUpdateEvents,
  syncNativeAutoUpdateDaemon,
  withCurrentVersion,
  DownloadProgress,
} from '../services/appUpdate';
import { registerAppUpdateTapListener } from '../services/notifications';

const RECHECK_AFTER_MS = 30 * 60 * 1000;

export interface UpdateContextValue {
  /** Details of the newer version, or null when the app is up to date (or nothing is known yet). */
  info: AppReleaseInfo | null;
  hasUpdate: boolean;
  openPrompt: () => void;
  closePrompt: () => void;
  // Resilient background daemon download & install lifecycle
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

  const launchPromptDone = useRef(false);
  const lastCheckAt = useRef(0);
  const inFlight = useRef<Promise<AppReleaseInfo | null> | null>(null);
  const autoInstalledVersionRef = useRef<string | null>(null);
  const infoRef = useRef<AppReleaseInfo | null>(null);
  const autoConfigRef = useRef<AutoUpdateConfig>(DEFAULT_AUTO_UPDATE_CONFIG);

  useEffect(() => {
    infoRef.current = info;
    autoConfigRef.current = autoUpdateConfig;
  }, [info, autoUpdateConfig]);

  const tryAutoInstallIfAllowed = useCallback(
    async (fileUri: string, targetInfo: AppReleaseInfo | null) => {
      if (Platform.OS !== 'android' || !targetInfo?.latestVersion) return;
      if (!autoConfigRef.current.enabled) return;
      if (autoInstalledVersionRef.current === targetInfo.latestVersion) return;
      if (!canRequestPackageInstalls()) {
        refreshReadyInstallNotification(targetInfo.latestVersion, targetInfo.apkSize);
        return;
      }
      if (AppState.currentState !== 'active') return;
      autoInstalledVersionRef.current = targetInfo.latestVersion;
      try {
        await installDownloadedApk(fileUri, targetInfo.apkSize);
      } catch {
        // User or OS may still inspect via Install Now CTA / notification.
      }
    },
    []
  );

  /** Asks GitHub, or the cache when offline. Concurrent callers share one request. */
  const check = useCallback((): Promise<AppReleaseInfo | null> => {
    if (inFlight.current) {
      return inFlight.current;
    }
    const run = (async (): Promise<AppReleaseInfo | null> => {
      const result = await checkForAppUpdate();
      lastCheckAt.current = Date.now();
      let known: AppReleaseInfo | null;
      if (result.checkFailed) {
        const cached = await loadCachedUpdate();
        known = cached ? withCurrentVersion(cached, CURRENT_APP_VERSION) : null;
      } else {
        await saveCachedUpdate(result);
        known = result;
      }
      const pending = known && known.hasUpdate ? known : null;
      setInfo(pending);

      if (pending?.apkSize) {
        const existing = await checkExistingCompleteApk(pending.apkSize);
        if (existing) {
          setReadyFileUri(existing);
          refreshReadyInstallNotification(pending.latestVersion, pending.apkSize);
        }
      }
      return pending;
    })().finally(() => {
      inFlight.current = null;
    });
    inFlight.current = run;
    return run;
  }, []);

  // Load auto-update daemon config, initial unknown-apps onboarding, cached release & fresh check.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const cfg = await getAutoUpdateConfig();
      if (!cancelled) {
        setAutoUpdateConfigState(cfg);
        syncNativeAutoUpdateDaemon(cfg);
      }

      if (Platform.OS === 'android') {
        const allowed = canRequestPackageInstalls();
        if (!cancelled) setCanInstallPackages(allowed);
        if (!allowed) {
          const done = await getInitialInstallOnboardingDone();
          if (!done && !cancelled) {
            setInstallSetupVisible(true);
          }
        }
      }

      const cached = await loadCachedUpdate();
      if (!cancelled && cached) {
        const rebased = withCurrentVersion(cached, CURRENT_APP_VERSION);
        if (rebased.hasUpdate) {
          setInfo(rebased);
          if (rebased.apkSize) {
            const existing = await checkExistingCompleteApk(rebased.apkSize);
            if (existing && !cancelled) setReadyFileUri(existing);
          }
        }
      }

      const known = await check();
      if (!cancelled && known && !launchPromptDone.current) {
        launchPromptDone.current = true;
        setInstallSetupVisible(false);
        setPromptVisible(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [check]);

  // Subscribe to native Android daemon download / check events.
  useEffect(() => {
    return subscribeNativeAutoUpdateEvents({
      onAutoUpdateFound: (found) => {
        setInfo(found);
        void saveCachedUpdate(found);
      },
      onProgress: (p) => {
        setIsDownloading(true);
        setDownloadProgress(p);
      },
      onComplete: (fileUri) => {
        setReadyFileUri(fileUri);
        setIsDownloading(false);
        setDownloadError(null);
        const curInfo = infoRef.current;
        if (curInfo) {
          void tryAutoInstallIfAllowed(fileUri, curInfo);
        }
      },
      onError: (msg) => {
        setDownloadError(msg);
        setIsDownloading(false);
      },
    });
  }, [tryAutoInstallIfAllowed]);

  // Refresh Unknown-Apps permission & update daemon when returning to the app.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      const allowed = canRequestPackageInstalls();
      setCanInstallPackages(allowed);
      if (allowed) {
        setInstallSetupVisible(false);
        void setInitialInstallOnboardingDone(true);
        const curInfo = infoRef.current;
        if (curInfo) {
          refreshReadyInstallNotification(curInfo.latestVersion, curInfo.apkSize);
        }
      }
      if (Date.now() - lastCheckAt.current > RECHECK_AFTER_MS) {
        void check();
      }
    });
    return () => subscription.remove();
  }, [check]);

  // Tapping the push notification opens the popup.
  useEffect(() => {
    const unsubscribe = registerAppUpdateTapListener(() => {
      void check().then((known) => {
        if (known) {
          setPromptVisible(true);
        }
      });
    });
    return () => unsubscribe?.();
  }, [check]);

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

  const installLater = useCallback((): void => {
    setPromptVisible(false);
  }, []);

  const dismissError = useCallback((): void => {
    setDownloadError(null);
  }, []);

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
