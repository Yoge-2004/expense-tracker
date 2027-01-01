/**
 * @file CaptureGuideHealthStep.tsx
 * @description Step 4 live background sync health diagnostics card for CaptureGuideModal.
 */

import React from 'react';
import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText as Text } from '../primitives/ThemedText';
import { PressScale } from '../ui';
import { ensureColorContrast, type ThemeColors } from '../../constants/theme';
import { type BackgroundSyncStatus } from '../../services/notifications/capture/notificationCapture';
import { styles } from './captureGuideStyles';

const ERROR_LABELS: Record<string, string> = {
  auth_expired: 'Sign-in expired — sign out and sign back in to resume',
  categories_unavailable: 'Waiting for categories to load online',
  network: 'Offline or timed out — will retry automatically',
};

function describeSyncError(code: string): string {
  if (!code) return 'None';
  if (ERROR_LABELS[code]) return ERROR_LABELS[code];
  if (code.startsWith('http_')) return `Server error (${code.replace('http_', 'HTTP ')}) — will retry automatically`;
  return code;
}

function formatLastTime(ts: number): string {
  if (!ts || ts <= 0) return 'Not yet';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86_400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86_400)}d ago`;
}

function DiagRow({
  colors: c,
  label,
  value,
  tone,
}: {
  colors: ThemeColors;
  label: string;
  value: string;
  tone: 'ok' | 'warn' | 'muted';
}) {
  const valueColor =
    tone === 'ok'
      ? ensureColorContrast(c.success, c.surface, 4.2)
      : tone === 'warn'
        ? ensureColorContrast(c.warning, c.surface, 4.2)
        : c.textMuted;
  return (
    <View style={styles.diagRow}>
      <Text style={[styles.diagLabel, { color: c.textMuted }]}>{label}</Text>
      <Text numeric style={[styles.diagValue, { color: valueColor }]} numberOfLines={2}>
        {value}
      </Text>
    </View>
  );
}

interface CaptureGuideHealthStepProps {
  colors: ThemeColors;
  status: BackgroundSyncStatus;
  isFullyHealthy: boolean;
  primaryInk: string;
  successInk: string;
  warningInk: string;
  onOpenBattery: () => void;
  onClose: () => void;
}

/** Renders live closed-app background sync diagnostics, session health, and battery mode. */
export function CaptureGuideHealthStep({
  colors: c,
  status,
  isFullyHealthy,
  primaryInk,
  successInk,
  warningInk,
  onOpenBattery,
  onClose,
}: CaptureGuideHealthStepProps) {
  return (
    <View style={[styles.stepCard, { backgroundColor: c.inputBg }]}>
      <View style={styles.healthHero}>
        <View
          style={[
            styles.doneIconCircle,
            { backgroundColor: isFullyHealthy ? c.success + '22' : c.warning + '22' },
          ]}
        >
          <Ionicons
            name={isFullyHealthy ? 'checkmark-done' : 'pulse-outline'}
            size={26}
            color={isFullyHealthy ? successInk : warningInk}
          />
        </View>
        <Text style={[styles.doneTitle, { color: c.text }]}>
          {isFullyHealthy ? 'Background capture ready' : 'Background sync health'}
        </Text>
        <Text style={[styles.doneSub, { color: c.textMuted }]}>
          OTPs and personal chats are ignored. Failed syncs retry automatically with Android JobScheduler once online.
        </Text>
      </View>

      <View style={[styles.diagCard, { backgroundColor: c.surface }]}>
        <DiagRow
          colors={c}
          label="Closed-app worker"
          value={
            status.runtime === 'native-v2'
              ? 'Active (v1.3.0+)'
              : status.runtime === 'native-legacy'
                ? 'Legacy (syncs on open)'
                : 'Expo Go (unavailable)'
          }
          tone={status.runtime === 'native-v2' ? 'ok' : 'warn'}
        />
        <DiagRow
          colors={c}
          label="Saved sign-in session"
          value={
            status.hasSession === null
              ? 'Unavailable'
              : status.sessionExpired
                ? 'Expired — sign in again'
                : status.hasSession
                  ? 'Active'
                  : 'Not signed in'
          }
          tone={status.hasSession === true ? 'ok' : 'warn'}
        />
        <DiagRow
          colors={c}
          label="Pending queue"
          value={status.queueSize === 0 ? '0 queued' : `${status.queueSize} waiting`}
          tone={status.queueSize === 0 ? 'ok' : 'warn'}
        />
        <DiagRow
          colors={c}
          label="Battery mode"
          value={
            status.ignoringBatteryOptimizations === null
              ? 'Unknown'
              : status.ignoringBatteryOptimizations
                ? 'Unrestricted'
                : 'Optimized (may delay)'
          }
          tone={status.ignoringBatteryOptimizations === true ? 'ok' : 'warn'}
        />
        <DiagRow
          colors={c}
          label="Last background sync"
          value={formatLastTime(status.lastSyncAtMs)}
          tone="muted"
        />
        {status.lastSyncError ? (
          <DiagRow
            colors={c}
            label="Last issue"
            value={describeSyncError(status.lastSyncError)}
            tone="warn"
          />
        ) : null}
      </View>

      {status.ignoringBatteryOptimizations === false && (
        <>
          <Text style={[styles.doneSub, { color: c.textMuted, textAlign: 'left', marginTop: 2 }]}>
            Android 15/16+: open App battery usage, turn on Allow background usage, then tap the &quot;Allow background usage&quot; text to choose Unrestricted.
          </Text>
          <PressScale
            onPress={onOpenBattery}
            haptic="light"
            style={[styles.secondaryBtn, { backgroundColor: c.cardTotalBg }]}
          >
            <Text style={[styles.secondaryBtnText, { color: primaryInk }]}>
              Set battery to Unrestricted
            </Text>
          </PressScale>
        </>
      )}

      <PressScale
        onPress={onClose}
        haptic="medium"
        style={[styles.primaryBtn, { backgroundColor: c.primary }]}
        accessibilityLabel="Finish setup guide"
      >
        <Text style={[styles.primaryBtnText, { color: c.onPrimary }]}>Done</Text>
      </PressScale>
    </View>
  );
}
