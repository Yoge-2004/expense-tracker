/**
 * @file CaptureGuideModal.tsx
 * @description Interactive step-by-step guided wizard shell for Android 13+ Restricted Settings,
 * Notification Access, Bank SMS, Confirmation Alerts, Battery Optimization, and iPhone Shortcuts.
 */

import React from 'react';
import { Platform, ScrollView, View, useWindowDimensions } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { ThemeColors, ensureColorContrast } from '../constants/theme';
import { AnimatedSheetModal, ModalHeader } from './ui';
import { useCaptureGuideController } from '../hooks/useCaptureGuideController';
import { styles } from './capture/captureGuideStyles';
import { CaptureGuideIosView } from './capture/CaptureGuideIosView';
import { CaptureGuideSteps } from './capture/CaptureGuideSteps';
import { CaptureGuideHealthStep } from './capture/CaptureGuideHealthStep';
import {
  CaptureGuideFeedbackBanner,
  CaptureGuideRuntimeNotices,
  CaptureGuideStepper,
} from './capture/CaptureGuideHeaderChrome';

interface CaptureGuideModalProps {
  visible: boolean;
  onClose: () => void;
  onStatusChange?: () => void;
  colors: ThemeColors;
  initialReturnedRestricted?: boolean;
}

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
        <CaptureGuideStepper
          colors={c}
          step={step}
          status={status}
          isExpoGo={isExpoGo}
          isFullyHealthy={isFullyHealthy}
          successInk={successInk}
          onSetStep={setStep}
        />
      )}

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollBody}
        bounces={false}
      >
        {!isIos && (
          <CaptureGuideRuntimeNotices
            colors={c}
            isExpoGo={isExpoGo}
            isLegacyNative={isLegacyNative}
            warningInk={warningInk}
          />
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
              <CaptureGuideFeedbackBanner
                colors={c}
                banner={feedbackBanner}
                primaryInk={primaryInk}
                successInk={successInk}
                warningInk={warningInk}
              />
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
