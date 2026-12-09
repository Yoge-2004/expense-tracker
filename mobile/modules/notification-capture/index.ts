import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

export interface SetupDiagnostics {
  sdkInt: number;
  installerPackage: string;
  restrictedSettingsPossible: boolean;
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
  drainQueue(): string;
  addListener?(
    eventName: 'onTransactionCaptured',
    listener: (event: { queueSize?: number }) => void
  ): { remove: () => void };
}

const native: NotificationCaptureNative | null =
  Platform.OS === 'android'
    ? requireOptionalNativeModule<NotificationCaptureNative>('NotificationCapture')
    : null;

export default native;
