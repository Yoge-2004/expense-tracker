/**
 * @file CaptureGuideHeaderChrome.tsx
 * @description Android wizard progress stepper, runtime notices, and feedback banner for CaptureGuideModal (SRP).
 */
import React from 'react';
import { TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText as Text } from '../primitives/ThemedText';
import type { ThemeColors } from '../../constants/theme';
import type { BackgroundSyncStatus } from '../../services/notifications/capture/notificationCapture';
import type { FeedbackBanner, WizardStep } from '../../hooks/capture/useCaptureGuideController';
import { styles } from './captureGuideStyles';

const WIZARD_STEPS = [
  { num: 1 as WizardStep, label: 'Start' },
  { num: 2 as WizardStep, label: 'Trust app' },
  { num: 3 as WizardStep, label: 'Verify' },
  { num: 4 as WizardStep, label: 'Health' },
] as const;

interface StepperProps {
  colors: ThemeColors;
  step: WizardStep;
  status: BackgroundSyncStatus;
  isExpoGo: boolean;
  isFullyHealthy: boolean;
  successInk: string;
  onSetStep: (step: WizardStep) => void;
}

/** Progress bar and interactive step dots for the 4-step Android capture setup wizard. */
export function CaptureGuideStepper({
  colors: c,
  step,
  status,
  isExpoGo,
  isFullyHealthy,
  successInk,
  onSetStep,
}: StepperProps) {
  const progressPct = step === 1 ? 25 : step === 2 ? 55 : step === 3 ? 85 : 100;
  return (
    <View style={styles.stepperWrap}>
      <View style={[styles.progressTrack, { backgroundColor: c.trackBg }]}>
        <View
          style={[
            styles.progressFill,
            {
              width: `${progressPct}%`,
              backgroundColor: step === 4 && isFullyHealthy ? c.success : step === 4 ? c.warning : c.primary,
            },
          ]}
        />
      </View>
      <View style={styles.stepDotsRow}>
        {WIZARD_STEPS.map((item) => {
          const done =
            item.num === 3
              ? status.accessGranted && status.hasSmsPermission
              : item.num < step && !isExpoGo;
          const active = step === item.num;
          return (
            <TouchableOpacity
              key={item.num}
              onPress={() => onSetStep(item.num)}
              style={styles.stepDotBtn}
              accessibilityRole="button"
            >
              <View
                style={[
                  styles.stepDot,
                  { backgroundColor: done ? c.success : active ? c.primary : c.inputBg },
                ]}
              >
                {done ? (
                  <Ionicons name="checkmark" size={11} color={c.onSuccess} />
                ) : (
                  <Text numeric style={[styles.stepDotNum, { color: active ? c.onPrimary : c.textMuted }]}>
                    {item.num}
                  </Text>
                )}
              </View>
              <Text
                style={[
                  styles.stepDotLabel,
                  { color: active ? c.text : done ? successInk : c.textMuted },
                ]}
                numberOfLines={1}
              >
                {item.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

interface NoticesProps {
  colors: ThemeColors;
  isExpoGo: boolean;
  isLegacyNative: boolean;
  warningInk: string;
}

/** Runtime capability notices for Expo Go previews or pre-v1.3.0 native builds. */
export function CaptureGuideRuntimeNotices({
  colors: c,
  isExpoGo,
  isLegacyNative,
  warningInk,
}: NoticesProps) {
  return (
    <>
      {isExpoGo && (
        <View style={[styles.noticeCard, { backgroundColor: c.warning + '18' }]}>
          <Ionicons name="information-circle-outline" size={18} color={warningInk} style={styles.noticeIcon} />
          <Text style={[styles.noticeText, { color: c.text }]}>
            You are previewing inside <Text style={{ fontWeight: '700' }}>Expo Go</Text>. Android Notification Access and SMS receivers only work inside the installed Expense Tracker APK build.
          </Text>
        </View>
      )}
      {isLegacyNative && (
        <View style={[styles.noticeCard, { backgroundColor: c.warning + '18' }]}>
          <Ionicons name="cloud-download-outline" size={18} color={warningInk} style={styles.noticeIcon} />
          <Text style={[styles.noticeText, { color: c.text }]}>
            This APK build predates native closed-app syncing. It queues alerts while closed and records them when you open the app. Install <Text style={{ fontWeight: '700' }}>v1.3.0+</Text> for instant background recording with automatic retries.
          </Text>
        </View>
      )}
    </>
  );
}

interface BannerProps {
  colors: ThemeColors;
  banner: FeedbackBanner;
  primaryInk: string;
  successInk: string;
  warningInk: string;
}

/** Contextual feedback banner shown after returning from Android settings screens. */
export function CaptureGuideFeedbackBanner({
  colors: c,
  banner,
  primaryInk,
  successInk,
  warningInk,
}: BannerProps) {
  const toneBg =
    (banner.tone === 'success' ? c.success : banner.tone === 'warning' ? c.warning : c.primary) + '1A';
  const iconName =
    banner.tone === 'success'
      ? 'checkmark-circle'
      : banner.tone === 'warning'
        ? 'alert-circle'
        : 'sparkles-outline';
  const iconColor =
    banner.tone === 'success' ? successInk : banner.tone === 'warning' ? warningInk : primaryInk;

  return (
    <View style={[styles.noticeCard, { backgroundColor: toneBg }]}>
      <Ionicons name={iconName} size={18} color={iconColor} style={styles.noticeIcon} />
      <Text style={[styles.noticeText, { color: c.text }]}>{banner.text}</Text>
    </View>
  );
}
