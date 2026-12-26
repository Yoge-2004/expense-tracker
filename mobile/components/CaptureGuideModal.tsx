/**
 * @file CaptureGuideModal.tsx
 * @description Interactive step-by-step guided wizard shell for Android 13+ Restricted Settings,
 * Notification Access, Bank SMS, Confirmation Alerts, Battery Optimization, and iPhone Shortcuts.
 */

import React from 'react';
import {
  Platform,
  ScrollView,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText as Text } from './ThemedText';
import { ThemeColors, ensureColorContrast } from '../constants/theme';
import { AnimatedSheetModal, ModalHeader } from './ui';
import { useCaptureGuideController, type WizardStep } from '../hooks/useCaptureGuideController';
import { styles } from './capture/captureGuideStyles';
import { CaptureGuideIosView } from './capture/CaptureGuideIosView';
import { CaptureGuideSteps } from './capture/CaptureGuideSteps';
import { CaptureGuideHealthStep } from './capture/CaptureGuideHealthStep';

interface CaptureGuideModalProps {
  visible: boolean;
  onClose: () => void;
  onStatusChange?: () => void;
  colors: ThemeColors;
  initialReturnedRestricted?: boolean;
}

const WIZARD_STEPS = [
  { num: 1 as WizardStep, label: 'Start' },
  { num: 2 as WizardStep, label: 'Trust app' },
  { num: 3 as WizardStep, label: 'Verify' },
  { num: 4 as WizardStep, label: 'Health' },
] as const;

/** Interactive setup guide explaining Android notification listener and SMS capture permissions. */
export function CaptureGuideModal({
  visible,
  onClose,
  onStatusChange,
  colors: c,
  initialReturnedRestricted = false,
}: CaptureGuideModalProps) {
  const { width: winWidth, height: winHeight } = useWindowDimensions();
  const isCenteredDialog = winWidth >= 600 || winHeight < 580;

  const {
    status,
    smsBlocked,
    postNotifBlocked,
    step,
    setStep,
    feedbackBanner,
    copiedWhich,
    handleOpenAccess,
    handleOpenAppInfo,
    handleRequestSms,
    handleRequestPostNotifs,
    handleOpenBattery,
    handleCopyUrl,
  } = useCaptureGuideController(visible, initialReturnedRestricted, onStatusChange);

  const isIos = Platform.OS === 'ios';
  const isExpoGo = status.runtime === 'expo-go';
  const isLegacyNative = status.runtime === 'native-legacy';
  const isFullyHealthy =
    status.accessGranted &&
    status.hasSmsPermission &&
    status.hasNativeBackgroundSync &&
    !status.sessionExpired;
  const progressPct = step === 1 ? 25 : step === 2 ? 55 : step === 3 ? 85 : 100;
  const maxSheetHeight = Math.max(360, Math.min(winHeight * 0.9, isCenteredDialog ? 680 : winHeight * 0.9));

  const primaryInk = ensureColorContrast(c.primary, c.inputBg, 4.5);
  const successInk = ensureColorContrast(c.success, c.inputBg, 4.5);
  const warningInk = ensureColorContrast(c.warning, c.inputBg, 4.5);

  return (
    <AnimatedSheetModal
      visible={visible}
      onClose={onClose}
      handleColor={c.textMuted + '40'}
      sheetStyle={[
        styles.sheet,
        {
          backgroundColor: c.surface,
          maxWidth: isCenteredDialog ? 540 : '100%',
          height: isCenteredDialog ? 640 : maxSheetHeight,
          borderRadius: isCenteredDialog ? 28 : 0,
          borderTopLeftRadius: 28,
          borderTopRightRadius: 28,
        },
      ]}
    >
      <View style={styles.headerWrap}>
        <ModalHeader
          colors={c}
          title={isIos ? 'iPhone capture' : 'Auto-capture setup'}
          subtitle={
            isIos
              ? 'Apple Shortcuts and clipboard detection'
              : step === 4
                ? 'Live permission and background sync status'
                : `Step ${step} of 4 · Auto-verifies when you return`
          }
          icon="flash-outline"
          onClose={onClose}
          closeLabel="Close capture setup guide"
        />
      </View>

      {!isIos && (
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
                  onPress={() => setStep(item.num)}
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
                      <Text
                        numeric
                        style={[
                          styles.stepDotNum,
                          { color: active ? c.onPrimary : c.textMuted },
                        ]}
                      >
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
      )}

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollBody}
        bounces={false}
      >
        {!isIos && isExpoGo && (
          <View style={[styles.noticeCard, { backgroundColor: c.warning + '18' }]}>
            <Ionicons name="information-circle-outline" size={18} color={warningInk} style={styles.noticeIcon} />
            <Text style={[styles.noticeText, { color: c.text }]}>
              You are previewing inside <Text style={{ fontWeight: '700' }}>Expo Go</Text>. Android Notification Access and SMS receivers only work inside the installed Expense Tracker APK build.
            </Text>
          </View>
        )}

        {!isIos && isLegacyNative && (
          <View style={[styles.noticeCard, { backgroundColor: c.warning + '18' }]}>
            <Ionicons name="cloud-download-outline" size={18} color={warningInk} style={styles.noticeIcon} />
            <Text style={[styles.noticeText, { color: c.text }]}>
              This APK build predates native closed-app syncing. It queues alerts while closed and records them when you open the app. Install <Text style={{ fontWeight: '700' }}>v1.3.0+</Text> for instant background recording with automatic retries.
            </Text>
          </View>
        )}

        {isIos ? (
          <CaptureGuideIosView
            colors={c}
            primaryInk={primaryInk}
            copiedWhich={copiedWhich}
            onCopyUrl={(kind, value) => void handleCopyUrl(kind, value)}
          />
        ) : (
          <Animated.View key={`guide-step-${step}`} entering={FadeIn.duration(180)} style={styles.stepStack}>
            {feedbackBanner && (
              <View
                style={[
                  styles.noticeCard,
                  {
                    backgroundColor:
                      (feedbackBanner.tone === 'success'
                        ? c.success
                        : feedbackBanner.tone === 'warning'
                          ? c.warning
                          : c.primary) + '1A',
                  },
                ]}
              >
                <Ionicons
                  name={
                    feedbackBanner.tone === 'success'
                      ? 'checkmark-circle'
                      : feedbackBanner.tone === 'warning'
                        ? 'alert-circle'
                        : 'sparkles-outline'
                  }
                  size={18}
                  color={
                    feedbackBanner.tone === 'success'
                      ? successInk
                      : feedbackBanner.tone === 'warning'
                        ? warningInk
                        : primaryInk
                  }
                  style={styles.noticeIcon}
                />
                <Text style={[styles.noticeText, { color: c.text }]}>{feedbackBanner.text}</Text>
              </View>
            )}

            {step !== 4 ? (
              <CaptureGuideSteps
                step={step}
                colors={c}
                primaryInk={primaryInk}
                status={status}
                smsBlocked={smsBlocked}
                postNotifBlocked={postNotifBlocked}
                onSetStep={setStep}
                onOpenAccess={handleOpenAccess}
                onOpenAppInfo={handleOpenAppInfo}
                onRequestSms={() => void handleRequestSms()}
                onRequestPostNotifs={() => void handleRequestPostNotifs()}
                onOpenBattery={handleOpenBattery}
              />
            ) : (
              <CaptureGuideHealthStep
                colors={c}
                status={status}
                isFullyHealthy={isFullyHealthy}
                primaryInk={primaryInk}
                successInk={successInk}
                warningInk={warningInk}
                onOpenBattery={handleOpenBattery}
                onClose={onClose}
              />
            )}
          </Animated.View>
        )}
      </ScrollView>
    </AnimatedSheetModal>
  );
}
