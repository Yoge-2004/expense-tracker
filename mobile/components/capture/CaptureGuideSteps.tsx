/**
 * @file CaptureGuideSteps.tsx
 * @description Android setup wizard Steps 1–3 dispatcher (delegates Step 3 to CaptureGuideVerifyStep).
 */

import React from 'react';
import { TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText as Text } from '../primitives/ThemedText';
import { PressScale } from '../ui';
import type { ThemeColors } from '../../constants/theme';
import type { BackgroundSyncStatus } from '../../services/notifications/capture/notificationCapture';
import type { WizardStep } from '../../hooks/capture/useCaptureGuideController';
import { styles } from './captureGuideStyles';
import { CaptureGuideVerifyStep } from './CaptureGuideVerifyStep';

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
export function CaptureGuideSteps(props: CaptureGuideStepsProps) {
  const { step, colors: c, primaryInk, onSetStep, onOpenAccess, onOpenAppInfo } = props;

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
            On sideloaded Android 13–16+ APKs, Android may block the switch once with{' '}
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
              <Text style={{ fontWeight: '700', color: primaryInk }}>A.</Text> Pixel, Motorola &amp; Android 16+ Desktop: tap the{' '}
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

  return <CaptureGuideVerifyStep {...props} />;
}
