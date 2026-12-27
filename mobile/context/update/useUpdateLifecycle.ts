/**
 * @file useUpdateLifecycle.ts
 * @description App-update check, launch hydration, native daemon subscription, AppState foreground
 * recheck, and notification tap listener extracted from {@link ./UpdateContext} (SRP).
 */
import { useCallback, useEffect, useRef } from 'react';
import { AppState, Platform } from 'react-native';
import {
  AppReleaseInfo,
  AutoUpdateConfig,
  CURRENT_APP_VERSION,
  DownloadProgress,
  canRequestPackageInstalls,
  checkExistingCompleteApk,
  checkForAppUpdate,
  getAutoUpdateConfig,
  getInitialInstallOnboardingDone,
  installDownloadedApk,
  loadCachedUpdate,
  refreshReadyInstallNotification,
  saveCachedUpdate,
  setInitialInstallOnboardingDone,
  subscribeNativeAutoUpdateEvents,
  syncNativeAutoUpdateDaemon,
  withCurrentVersion,
} from '../../services/appUpdate';
import { registerAppUpdateTapListener } from '../../services/notifications/alerts/notifications';

const RECHECK_AFTER_MS = 30 * 60 * 1000;

export interface UpdateLifecycleParams {
  info: AppReleaseInfo | null;
  autoUpdateConfig: AutoUpdateConfig;
  setInfo: (info: AppReleaseInfo | null) => void;
  setPromptVisible: (visible: boolean) => void;
  setIsDownloading: (downloading: boolean) => void;
  setDownloadProgress: (progress: DownloadProgress | null) => void;
  setDownloadError: (error: string | null) => void;
  setReadyFileUri: (uri: string | null) => void;
  setCanInstallPackages: (allowed: boolean) => void;
  setInstallSetupVisible: (visible: boolean) => void;
  setAutoUpdateConfigState: (config: AutoUpdateConfig) => void;
}

export function useUpdateLifecycle(params: UpdateLifecycleParams): void {
  const {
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
  } = params;

  const launchPromptDone = useRef(false);
  const lastCheckAt = useRef(0);
  const inFlight = useRef<Promise<AppReleaseInfo | null> | null>(null);
  const autoInstalledVersionRef = useRef<string | null>(null);
  const infoRef = useRef<AppReleaseInfo | null>(null);
  const autoConfigRef = useRef<AutoUpdateConfig>(autoUpdateConfig);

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
  }, [setInfo, setReadyFileUri]);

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
          if (!done && !cancelled) setInstallSetupVisible(true);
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
  }, [check, setAutoUpdateConfigState, setCanInstallPackages, setInfo, setInstallSetupVisible, setPromptVisible, setReadyFileUri]);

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
        if (curInfo) void tryAutoInstallIfAllowed(fileUri, curInfo);
      },
      onError: (msg) => {
        setDownloadError(msg);
        setIsDownloading(false);
      },
    });
  }, [setDownloadError, setDownloadProgress, setInfo, setIsDownloading, setReadyFileUri, tryAutoInstallIfAllowed]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      const allowed = canRequestPackageInstalls();
      setCanInstallPackages(allowed);
      if (allowed) {
        setInstallSetupVisible(false);
        void setInitialInstallOnboardingDone(true);
        const curInfo = infoRef.current;
        if (curInfo) refreshReadyInstallNotification(curInfo.latestVersion, curInfo.apkSize);
      }
      if (Date.now() - lastCheckAt.current > RECHECK_AFTER_MS) void check();
    });
    return () => subscription.remove();
  }, [check, setCanInstallPackages, setInstallSetupVisible]);

  useEffect(() => {
    const unsubscribe = registerAppUpdateTapListener(() => {
      void check().then((known) => {
        if (known) setPromptVisible(true);
      });
    });
    return () => unsubscribe?.();
  }, [check, setPromptVisible]);
}
