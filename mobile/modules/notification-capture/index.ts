import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

export interface SetupDiagnostics {
  sdkInt: number;
  installerPackage: string;
  restrictedSettingsPossible: boolean;
}

export interface NativeBackgroundSyncStatus {
  hasNativeBackgroundSync: boolean;
  hasSession: boolean;
  sessionExpired: boolean;
  queueSize: number;
  accessGranted: boolean;
  hasSmsPermission: boolean;
  canPostNotifications: boolean;
  ignoringBatteryOptimizations: boolean;
  instantAlertsEnabled: boolean;
  isPaused: boolean;
  lastSyncAtMs: number;
  lastRecordedAtMs: number;
  lastSyncError: string;
}

export interface NativeDownloadProgressEvent {
  downloadedBytes: number;
  totalBytes: number;
  percent: number;
  bytesPerSecond: number;
  etaSeconds: number;
  stage: string;
  versionLabel: string;
}

/** The Android module in ./android. It is absent in Expo Go, on iOS and in builds made before it existed. */
export interface NotificationCaptureNative {
  isAccessGranted(): boolean;
  hasSmsPermission?(): boolean;
  openAccessSettings(): 'detail' | 'list' | 'app';
  openAppInfo(): boolean;
  getSetupDiagnostics?(): SetupDiagnostics;
  isPaused(): boolean;
  setPaused(paused: boolean): void;
  queueSize(): number;
  peekQueue?(): string;
  removeQueueKeys?(keysJson: string): void;
  markQueueItemSeen?(key: string, fp: string, pkg: string, atMs: number): void;
  drainQueue(): string;
  setCaptureSession?(baseUrl: string, userId: string, token: string): void;
  setCaptureBaseUrl?(baseUrl: string): void;
  clearCaptureSession?(): void;
  setCapturePreferences?(instantAlertsEnabled: boolean, soundEnabled: boolean): void;
  setThemeAccentColor?(hexColor: string): void;
  triggerBackgroundSync?(): boolean;
  syncCachedCategories?(userId: string, categoriesJson: string): void;
  canPostNotifications?(): boolean;
  openAppNotificationSettings?(): boolean;
  isIgnoringBatteryOptimizations?(): boolean;
  openBatteryOptimizationSettings?(): boolean;
  getBackgroundSyncStatus?(): NativeBackgroundSyncStatus;
  canRequestPackageInstalls?(): boolean;
  openInstallPermissionSettings?(): boolean;
  warmUpUpdateDownload?(url: string): void;
  getSupportedAbis?(): string[];
  checkExistingApk?(expectedBytes: number): string | null;
  startApkDownload?(url: string, expectedBytes: number, versionLabel: string): boolean;
  isApkDownloadActive?(): boolean;
  cancelApkDownload?(): void;
  installApk?(fileUri: string | null, expectedBytes: number): 'launched' | 'permission_required';
  refreshReadyNotification?(versionLabel: string, expectedBytes: number): void;
  showUpdateProgressNotification?(
    downloadedBytes: number,
    totalBytes: number,
    percent: number,
    bytesPerSecond: number,
    etaSeconds: number,
    stage: string,
    versionLabel: string
  ): void;
  cancelUpdateProgressNotification?(): void;
  setAutoUpdateConfig?(enabled: boolean, wifiOnly: boolean, intervalMinutes: number, currentVersion: string): void;
  addListener?(
    eventName:
      | 'onTransactionCaptured'
      | 'onTransactionSynced'
      | 'onUpdateDownloadProgress'
      | 'onUpdateDownloadComplete'
      | 'onUpdateDownloadError'
      | 'onAutoUpdateFound',
    listener: (event: Record<string, unknown>) => void
  ): { remove: () => void };
}

const native: NotificationCaptureNative | null =
  Platform.OS === 'android'
    ? requireOptionalNativeModule<NotificationCaptureNative>('NotificationCapture')
    : null;

export default native;
