/**
 * @file CaptureGuideVerifyStep.tsx
 * @description Android setup wizard Step 3 permission verification rows extracted from CaptureGuideSteps.tsx (SRP).
 */
import React from 'react';
import { TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText as Text } from '../primitives/ThemedText';
import { PressScale } from '../ui';
import { ensureColorContrast, type ThemeColors } from '../../constants/theme';
import type { BackgroundSyncStatus } from '../../services/notifications/capture/notificationCapture';
import type { WizardStep } from '../../hooks/capture/useCaptureGuideController';
import { styles } from './captureGuideStyles';

interface PermRowProps {
  colors: ThemeColors;
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  subtitle: string;
  done: boolean;
  actionLabel: string;
  onAction: () => void;
  optional?: boolean;
}

function PermRow({ colors: c, icon, title, subtitle, done, actionLabel, onAction, optional }: PermRowProps) {
  const accent = done ? c.success : optional ? c.warning : c.primary;
  const accentInk = ensureColorContrast(accent, c.surface, 4.2);
  return (
    <View style={[styles.permRow, { backgroundColor: c.surface }]}>
      <View style={styles.permLeft}>
        <View style={[styles.permIcon, { backgroundColor: accent + '1E' }]}>
          <Ionicons name={icon} size={18} color={accentInk} />
        </View>
        <View style={styles.permTextWrap}>
          <Text style={[styles.permTitle, { color: c.text }]} numberOfLines={1}>
            {title}
          </Text>
          <Text style={[styles.permSub, { color: done ? accentInk : c.textMuted }]} numberOfLines={2}>
            {subtitle}
          </Text>
        </View>
      </View>
      {!done && (
        <PressScale
          onPress={onAction}
          haptic="light"
          style={[styles.permBtn, { backgroundColor: c.primary }]}
        >
          <Text style={[styles.permBtnText, { color: c.onPrimary }]}>{actionLabel}</Text>
        </PressScale>
      )}
    </View>
  );
}

export interface CaptureGuideVerifyStepProps {
  colors: ThemeColors;
  primaryInk: string;
  status: BackgroundSyncStatus;
  smsBlocked: boolean;
  postNotifBlocked: boolean;
  onSetStep: (step: WizardStep) => void;
  onOpenAccess: (tag: 'try-access' | 'enable-access') => void;
  onOpenAppInfo: () => void;
  onRequestSms: () => void;
  onRequestPostNotifs: () => void;
  onOpenBattery: () => void;
}

/** Renders Android wizard Step 3: live permission checks and battery optimization controls. */
export function CaptureGuideVerifyStep({
  colors: c,
  primaryInk,
  status,
  smsBlocked,
  postNotifBlocked,
  onSetStep,
  onOpenAccess,
  onOpenAppInfo,
  onRequestSms,
  onRequestPostNotifs,
  onOpenBattery,
}: CaptureGuideVerifyStepProps) {
  return (
    <View style={[styles.stepCard, { backgroundColor: c.inputBg }]}>
      <Text style={[styles.stepHeading, { color: c.text }]}>
        3. Verify &amp; optimize
      </Text>
      <Text style={[styles.stepBody, { color: c.textMuted }]}>
        Every switch updates automatically when you return to the app.
      </Text>

      <PermRow
        colors={c}
        icon={status.accessGranted ? 'checkmark-circle' : 'notifications-outline'}
        title="UPI notification access"
        subtitle={status.accessGranted ? 'Verified · GPay, PhonePe, Paytm' : 'Required for UPI & bank alerts'}
        done={status.accessGranted}
        actionLabel="Enable"
        onAction={() => onOpenAccess('enable-access')}
      />

      <PermRow
        colors={c}
        icon={status.hasSmsPermission ? 'checkmark-circle' : 'chatbubble-ellipses-outline'}
        title="Bank SMS alerts"
        subtitle={
          status.hasSmsPermission
            ? 'Verified · debit & credit texts'
            : smsBlocked
              ? 'Blocked — allow in App info'
              : 'Required for bank SMS parsing'
        }
        done={status.hasSmsPermission}
        actionLabel={smsBlocked ? 'App info' : 'Allow'}
        onAction={() => (smsBlocked ? onOpenAppInfo() : onRequestSms())}
      />

      <PermRow
        colors={c}
        icon={status.canPostNotifications ? 'checkmark-circle' : 'alert-circle-outline'}
        title="Confirmation alerts"
        subtitle={
          status.canPostNotifications
            ? 'Active · shows auto-logged amounts'
            : 'Recommended · otherwise entries save silently'
        }
        done={status.canPostNotifications}
        actionLabel={postNotifBlocked ? 'Settings' : 'Allow'}
        onAction={onRequestPostNotifs}
        optional
      />

      <PermRow
        colors={c}
        icon={status.ignoringBatteryOptimizations === true ? 'checkmark-circle' : 'battery-charging-outline'}
        title="Unrestricted battery"
        subtitle={
          status.ignoringBatteryOptimizations === true
            ? 'Active · Doze will not delay sync'
            : status.ignoringBatteryOptimizations === null
              ? 'Available on APK v1.3.0+ · set Battery to Unrestricted'
              : 'Android 15/16+: App battery usage → tap Allow background usage text → Unrestricted'
        }
        done={status.ignoringBatteryOptimizations === true}
        actionLabel="Settings"
        onAction={onOpenBattery}
        optional
      />

      {!status.accessGranted && (
        <TouchableOpacity onPress={() => onSetStep(2)} style={styles.skipLink}>
          <Text style={[styles.skipLinkText, { color: primaryInk }]}>
            Switch still greyed out? Back to Step 2
          </Text>
        </TouchableOpacity>
      )}

      <PressScale
        onPress={() => onSetStep(4)}
        haptic="light"
        style={[styles.secondaryBtn, { backgroundColor: c.surface }]}
      >
        <Text style={[styles.secondaryBtnText, { color: c.text }]}>View sync health</Text>
      </PressScale>
    </View>
  );
}
