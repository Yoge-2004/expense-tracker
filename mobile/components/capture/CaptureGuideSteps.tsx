/**
 * @file CaptureGuideSteps.tsx
 * @description Android setup wizard Steps 1–3 (Notification access, Restricted settings, Permission checks).
 */

import React from 'react';
import { TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText as Text } from '../ThemedText';
import { PressScale } from '../ui';
import { ensureColorContrast, type ThemeColors } from '../../constants/theme';
import { type BackgroundSyncStatus } from '../../services/notificationCapture';
import { type WizardStep } from '../../hooks/useCaptureGuideController';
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

interface CaptureGuideStepsProps {
  step: 1 | 2 | 3;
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

/** Renders Android wizard Steps 1, 2, or 3 based on the active step. */
export function CaptureGuideSteps({
  step,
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
}: CaptureGuideStepsProps) {
  if (step === 1) {
    return (
      <View style={[styles.stepCard, { backgroundColor: c.inputBg }]}>
        <Text style={[styles.stepHeading, { color: c.text }]}>
          1. Open notification access once
        </Text>
        <Text style={[styles.stepBody, { color: c.textMuted }]}>
          Find <Text style={{ fontWeight: '700', color: c.text }}>Expense Tracker</Text> in Android&apos;s Notification access screen and try turning the switch on.
        </Text>

        <View style={[styles.hintBox, { backgroundColor: c.surface }]}>
          <Ionicons name="shield-checkmark-outline" size={16} color={primaryInk} style={styles.noticeIcon} />
          <Text style={[styles.hintText, { color: c.textMuted }]}>
            On sideloaded Android 13–15 APKs, Android may block the switch once with{' '}
            <Text style={{ fontWeight: '700', color: c.text }}>&quot;Restricted setting&quot;</Text>. Tap{' '}
            <Text style={{ fontWeight: '700', color: c.text }}>OK</Text> and return here to unlock it in Step 2.
          </Text>
        </View>

        <PressScale
          onPress={() => onOpenAccess('try-access')}
          haptic="light"
          style={[styles.primaryBtn, { backgroundColor: c.primary }]}
          accessibilityLabel="Open notification access"
        >
          <Ionicons name="notifications-outline" size={17} color={c.onPrimary} />
          <Text style={[styles.primaryBtnText, { color: c.onPrimary }]}>Open notification access</Text>
        </PressScale>

        <TouchableOpacity onPress={() => onSetStep(2)} style={styles.skipLink}>
          <Text style={[styles.skipLinkText, { color: c.textMuted }]}>
            Already saw &quot;Restricted setting&quot;? Go to Step 2 →
          </Text>
        </TouchableOpacity>
      </View>
    );
  }

  if (step === 2) {
    return (
      <View style={[styles.stepCard, { backgroundColor: c.inputBg }]}>
        <Text style={[styles.stepHeading, { color: c.text }]}>
          2. Allow restricted settings
        </Text>
        <Text style={[styles.stepBody, { color: c.textMuted }]}>
          Android requires one manual trust step for sideloaded apps before enabling Notification access.
        </Text>

        <View style={[styles.mockupCard, { backgroundColor: c.surface }]}>
          <View style={[styles.mockupTopBar, { borderBottomColor: c.border }]}>
            <View style={styles.mockupLeft}>
              <Ionicons name="arrow-back" size={15} color={c.textMuted} />
              <Text style={[styles.mockupBarTitle, { color: c.text }]}>App info</Text>
            </View>
            <View style={[styles.mockupDotsHighlight, { backgroundColor: c.cardTotalBg }]}>
              <Ionicons name="ellipsis-vertical" size={15} color={primaryInk} />
            </View>
          </View>

          <View style={styles.mockupMenuPreview}>
            <View style={[styles.mockupPopup, { backgroundColor: c.cardTotalBg }]}>
              <Ionicons name="shield-checkmark-outline" size={15} color={primaryInk} />
              <Text style={[styles.mockupPopupText, { color: c.text }]}>Allow restricted settings</Text>
            </View>
          </View>

          <View style={styles.miniSteps}>
            <Text style={[styles.miniStepText, { color: c.textMuted }]}>
              <Text style={{ fontWeight: '700', color: primaryInk }}>A.</Text> Motorola &amp; Pixel: tap the{' '}
              <Text style={{ fontWeight: '700', color: c.text }}>⋮ three dots</Text> at the top-right.
            </Text>
            <Text style={[styles.miniStepText, { color: c.textMuted }]}>
              <Text style={{ fontWeight: '700', color: primaryInk }}>B.</Text> Samsung, OnePlus &amp; Xiaomi: scroll to the bottom of App info for{' '}
              <Text style={{ fontWeight: '700', color: c.text }}>Allow restricted settings</Text>.
            </Text>
            <Text style={[styles.miniStepText, { color: c.textMuted }]}>
              <Text style={{ fontWeight: '700', color: primaryInk }}>C.</Text> Confirm with your PIN or fingerprint, then press Back to continue.
            </Text>
          </View>
        </View>

        <PressScale
          onPress={onOpenAppInfo}
          haptic="light"
          style={[styles.primaryBtn, { backgroundColor: c.primary }]}
          accessibilityLabel="Open app info"
        >
          <Ionicons name="settings-outline" size={17} color={c.onPrimary} />
          <Text style={[styles.primaryBtnText, { color: c.onPrimary }]}>Open app info</Text>
        </PressScale>

        <TouchableOpacity onPress={() => onSetStep(3)} style={styles.skipLink}>
          <Text style={[styles.skipLinkText, { color: c.textMuted }]}>
            Already allowed restricted settings → Continue
          </Text>
        </TouchableOpacity>
      </View>
    );
  }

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
              : 'Recommended · prevents Android Doze delays'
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
