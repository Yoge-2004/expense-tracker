/**
 * @file CaptureGuideModal.tsx
 * @description Interactive step-by-step guided wizard for Android 13+ Restricted Settings,
 * Notification Access, and Bank SMS permissions — fully themed via ThemeColors,
 * responsive across compact phones, landscape, foldables, tablets, and desktop,
 * with live AppState verification on return and automatic step progression.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  AppState,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ThemedText as Text } from './ThemedText';
import { ThemeColors } from '../constants/theme';
import {
  getCaptureDiagnostics,
  hasSmsPermission,
  isNotificationAccessGranted,
  openCaptureAccessSettings,
  openCaptureAppInfo,
  requestSmsPermissionWithStatus,
  setCapturePaused,
} from '../services/notificationCapture';

const IOS_TRANSACTION_URL = 'expensetracker://capture?amount=Amount&merchant=Merchant&direction=DEBIT';
const IOS_SMS_URL = 'expensetracker://capture?text=Shortcut%20Input';

interface CaptureGuideModalProps {
  visible: boolean;
  onClose: () => void;
  onStatusChange?: () => void;
  colors: ThemeColors;
  initialReturnedRestricted?: boolean;
}

type WizardStep = 1 | 2 | 3 | 4;

export function CaptureGuideModal({
  visible,
  onClose,
  onStatusChange,
  colors: c,
  initialReturnedRestricted = false,
}: CaptureGuideModalProps) {
  const insets = useSafeAreaInsets();
  const { width: winWidth, height: winHeight } = useWindowDimensions();
  const isCompactPhone = winWidth < 360;
  const isCenteredDialog = winWidth >= 600 || winHeight < 580;

  const [hasNotif, setHasNotif] = useState(false);
  const [hasSms, setHasSms] = useState(false);
  const [smsBlocked, setSmsBlocked] = useState(false);
  const [step, setStep] = useState<WizardStep>(1);
  const [feedbackBanner, setFeedbackBanner] = useState<{
    tone: 'info' | 'success' | 'warning';
    text: string;
  } | null>(null);
  const [copiedWhich, setCopiedWhich] = useState<'pay' | 'sms' | null>(null);

  const pendingAction = useRef<'none' | 'try-access' | 'app-info' | 'enable-access'>('none');
  const stepAnim = useRef(new Animated.Value(1)).current;

  const animateStepTransition = useCallback(
    (nextStep: WizardStep) => {
      stepAnim.setValue(0);
      setStep(nextStep);
      Animated.spring(stepAnim, {
        toValue: 1,
        friction: 7,
        tension: 80,
        useNativeDriver: true,
      }).start();
    },
    [stepAnim]
  );

  const verifyAndroidPermissions = useCallback(
    async (isReturnFromSettings: boolean) => {
      if (Platform.OS !== 'android') return;
      const notifOk = isNotificationAccessGranted();
      const smsOk = await hasSmsPermission();
      const diag = getCaptureDiagnostics();

      setHasNotif(notifOk);
      setHasSms(smsOk);
      if (smsOk) setSmsBlocked(false);
      onStatusChange?.();

      if (notifOk && smsOk) {
        pendingAction.current = 'none';
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        setFeedbackBanner({
          tone: 'success',
          text: 'Verified! Both UPI Notification Access and Bank SMS are active.',
        });
        animateStepTransition(4);
        return;
      }

      if (!isReturnFromSettings) {
        if (notifOk) {
          animateStepTransition(3);
          setFeedbackBanner({
            tone: 'success',
            text: 'UPI Notification Access is verified! Enable Bank SMS below to finish.',
          });
        } else if (initialReturnedRestricted) {
          animateStepTransition(2);
          setFeedbackBanner({
            tone: 'info',
            text: 'Unlock "Allow restricted settings" in App Info so Android enables the switch.',
          });
        } else if (!diag.restrictedSettingsPossible) {
          animateStepTransition(3);
          setFeedbackBanner(null);
        } else {
          animateStepTransition(1);
          setFeedbackBanner(null);
        }
        return;
      }

      const action = pendingAction.current;
      pendingAction.current = 'none';

      if (action === 'try-access') {
        if (notifOk) {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
          setFeedbackBanner({
            tone: 'success',
            text: 'Notification Access verified! Now allow Bank SMS to complete setup.',
          });
          animateStepTransition(3);
        } else {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
          setFeedbackBanner({
            tone: 'info',
            text: 'Step 1 done — Android locked the switch. Follow Step 2 to trust the app in App Info.',
          });
          animateStepTransition(2);
        }
      } else if (action === 'app-info') {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        setFeedbackBanner({
          tone: 'info',
          text: 'Returned from App Info! Now tap "Enable" on UPI Notification Access below.',
        });
        animateStepTransition(3);
      } else if (action === 'enable-access') {
        if (notifOk) {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
          setFeedbackBanner({
            tone: 'success',
            text: 'Notification Access verified! Allow Bank SMS below or finish setup.',
          });
          animateStepTransition(3);
        } else {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
          setFeedbackBanner({
            tone: 'warning',
            text: 'Notification Access is still off. If the switch was greyed out, tap Back to Step 2 to unlock Restricted Settings.',
          });
        }
      }
    },
    [animateStepTransition, initialReturnedRestricted, onStatusChange]
  );

  useEffect(() => {
    if (!visible) return;
    const timer = setTimeout(() => {
      void verifyAndroidPermissions(false);
    }, 0);
    return () => clearTimeout(timer);
  }, [visible, verifyAndroidPermissions]);

  useEffect(() => {
    if (!visible || Platform.OS !== 'android') return;
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active') {
        void verifyAndroidPermissions(true);
      }
    });
    return () => sub.remove();
  }, [visible, verifyAndroidPermissions]);

  const handleStep1OpenAccess = useCallback(() => {
    setCapturePaused(false);
    pendingAction.current = 'try-access';
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    openCaptureAccessSettings();
  }, []);

  const handleStep2OpenAppInfo = useCallback(() => {
    pendingAction.current = 'app-info';
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    openCaptureAppInfo();
  }, []);

  const handleStep3EnableNotif = useCallback(() => {
    setCapturePaused(false);
    pendingAction.current = 'enable-access';
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    openCaptureAccessSettings();
  }, []);

  const handleRequestSms = useCallback(async () => {
    setCapturePaused(false);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    const status = await requestSmsPermissionWithStatus();
    if (status === 'granted') {
      setHasSms(true);
      setSmsBlocked(false);
      onStatusChange?.();
      if (isNotificationAccessGranted()) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        setFeedbackBanner({
          tone: 'success',
          text: 'Verified! Both UPI Notification Access and Bank SMS are active.',
        });
        animateStepTransition(4);
      } else {
        setFeedbackBanner({
          tone: 'success',
          text: 'Bank SMS verified! Now turn on Notification Access for UPI apps.',
        });
      }
    } else if (status === 'blocked') {
      setSmsBlocked(true);
      setFeedbackBanner({
        tone: 'warning',
        text: 'SMS permission was blocked by Android. Open App Info → Permissions → SMS → Allow.',
      });
    }
  }, [animateStepTransition, onStatusChange]);

  const handleCopyUrl = useCallback(async (kind: 'pay' | 'sms', value: string) => {
    try {
      await Clipboard.setStringAsync(value);
      setCopiedWhich(kind);
      setTimeout(() => setCopiedWhich((prev) => (prev === kind ? null : prev)), 2000);
    } catch {
      /* best effort */
    }
  }, []);

  const isIos = Platform.OS === 'ios';
  const progressPct = step === 1 ? 33 : step === 2 ? 66 : step === 3 ? 90 : 100;
  const sheetMaxHeight = Math.max(320, Math.min(winHeight * 0.88, isCenteredDialog ? 660 : winHeight - insets.top - 24));
  const horizontalPad = isCompactPhone ? 14 : 20;

  return (
    <Modal visible={visible} transparent animationType={isCenteredDialog ? 'fade' : 'slide'} onRequestClose={onClose}>
      <View
        style={[
          styles.backdrop,
          {
            backgroundColor: c.overlay || 'rgba(0,0,0,0.62)',
            justifyContent: isCenteredDialog ? 'center' : 'flex-end',
            paddingHorizontal: isCenteredDialog ? 20 : 0,
            paddingVertical: isCenteredDialog ? 20 : 0,
          },
        ]}
      >
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: c.card,
              borderColor: c.borderAccent || c.border,
              maxHeight: sheetMaxHeight,
              paddingHorizontal: horizontalPad,
              paddingBottom: isCenteredDialog ? 20 : Math.max(20, insets.bottom + 14),
              borderRadius: isCenteredDialog ? 28 : 0,
              borderTopLeftRadius: 28,
              borderTopRightRadius: 28,
              borderWidth: isCenteredDialog ? 1 : StyleSheet.hairlineWidth,
            },
          ]}
        >
          {!isCenteredDialog && <View style={[styles.handle, { backgroundColor: c.border }]} />}

          <View style={styles.header}>
            <View style={styles.headerTextWrap}>
              <Text style={[styles.title, { color: c.text }]} numberOfLines={2}>
                {isIos ? 'iPhone Transaction Capture' : 'Guided Auto-Capture Setup'}
              </Text>
              <Text style={[styles.subtitle, { color: c.textMuted }]} numberOfLines={2}>
                {isIos
                  ? 'Apple Shortcuts + Instant Clipboard Detection'
                  : step === 4
                    ? 'All permissions verified and active'
                    : `Step ${step} of 3 · Auto-verifies when you return`}
              </Text>
            </View>
            <TouchableOpacity
              onPress={onClose}
              style={[styles.closeBtn, { backgroundColor: c.fillSubtle, borderColor: c.border }]}
              accessibilityRole="button"
              accessibilityLabel="Close capture setup guide"
            >
              <Ionicons name="close" size={18} color={c.textMuted} />
            </TouchableOpacity>
          </View>

          {!isIos && (
            <View style={styles.stepperWrap}>
              <View style={[styles.progressTrack, { backgroundColor: c.trackBg }]}>
                <View
                  style={[
                    styles.progressFill,
                    {
                      width: `${progressPct}%`,
                      backgroundColor: step === 4 ? c.success : c.primary,
                    },
                  ]}
                />
              </View>
              <View style={styles.stepDotsRow}>
                {[
                  { num: 1 as WizardStep, label: 'Prompt' },
                  { num: 2 as WizardStep, label: 'Trust App' },
                  { num: 3 as WizardStep, label: 'Verify' },
                ].map((item) => {
                  const done = step > item.num || (item.num === 3 && hasNotif && hasSms);
                  const active = step === item.num;
                  return (
                    <TouchableOpacity
                      key={item.num}
                      onPress={() => animateStepTransition(item.num)}
                      style={styles.stepDotBtn}
                      accessibilityRole="button"
                    >
                      <View
                        style={[
                          styles.stepDot,
                          {
                            backgroundColor: done
                              ? c.success
                              : active
                                ? c.primary
                                : c.fillSubtle,
                            borderColor: done ? c.success : active ? c.primary : c.border,
                          },
                        ]}
                      >
                        {done ? (
                          <Ionicons name="checkmark" size={12} color={c.onSuccess} />
                        ) : (
                          <Text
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
                          { color: active ? c.text : done ? c.success : c.textMuted },
                        ]}
                        numberOfLines={1}
                        adjustsFontSizeToFit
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
            {isIos ? (
              <>
                <View style={[styles.noticeCard, { backgroundColor: c.fillSubtle, borderColor: c.border }]}>
                  <Ionicons name="lock-closed-outline" size={18} color={c.primary} style={styles.noticeIcon} />
                  <Text style={[styles.noticeText, { color: c.text }]}>
                    iPhone keeps SMS and other apps&apos; notifications private. Log payments automatically using an{' '}
                    <Text style={{ fontWeight: '700' }}>Apple Shortcut Automation</Text> or{' '}
                    <Text style={{ fontWeight: '700' }}>Copy &amp; Open</Text>.
                  </Text>
                </View>

                <View style={[styles.stepCard, { backgroundColor: c.fillSubtle, borderColor: c.border }]}>
                  <Text style={[styles.stepHeading, { color: c.text }]}>Option A · Apple Pay / SMS Shortcut</Text>
                  <Text style={[styles.stepBody, { color: c.textMuted }]}>
                    1. Open <Text style={{ fontWeight: '700', color: c.text }}>Shortcuts</Text> →{' '}
                    <Text style={{ fontWeight: '700', color: c.text }}>Automation</Text> → tap{' '}
                    <Text style={{ fontWeight: '700', color: c.text }}>+</Text>.{'\n'}
                    2. Pick <Text style={{ fontWeight: '700', color: c.text }}>Transaction</Text> or{' '}
                    <Text style={{ fontWeight: '700', color: c.text }}>Message</Text> → choose{' '}
                    <Text style={{ fontWeight: '700', color: c.text }}>Run Immediately</Text>.{'\n'}
                    3. Add <Text style={{ fontWeight: '700', color: c.text }}>Open URLs</Text> and paste:
                  </Text>

                  <View style={[styles.codeBox, { backgroundColor: c.bg, borderColor: c.border }]}>
                    <Text style={[styles.codeLabel, { color: c.textMuted }]}>Apple Pay Automation</Text>
                    <Text style={[styles.codeText, { color: c.text }]} numberOfLines={2}>
                      {IOS_TRANSACTION_URL}
                    </Text>
                    <TouchableOpacity
                      onPress={() => void handleCopyUrl('pay', IOS_TRANSACTION_URL)}
                      style={[styles.copyBtn, { backgroundColor: c.primary + '1A', borderColor: c.primary + '55' }]}
                    >
                      <Ionicons
                        name={copiedWhich === 'pay' ? 'checkmark-circle' : 'copy-outline'}
                        size={14}
                        color={c.primary}
                      />
                      <Text style={[styles.copyBtnText, { color: c.primary }]}>
                        {copiedWhich === 'pay' ? 'Copied!' : 'Copy Apple Pay URL'}
                      </Text>
                    </TouchableOpacity>
                  </View>

                  <View style={[styles.codeBox, { backgroundColor: c.bg, borderColor: c.border, marginTop: 8 }]}>
                    <Text style={[styles.codeLabel, { color: c.textMuted }]}>Bank SMS Automation</Text>
                    <Text style={[styles.codeText, { color: c.text }]} numberOfLines={2}>
                      {IOS_SMS_URL}
                    </Text>
                    <TouchableOpacity
                      onPress={() => void handleCopyUrl('sms', IOS_SMS_URL)}
                      style={[styles.copyBtn, { backgroundColor: c.primary + '1A', borderColor: c.primary + '55' }]}
                    >
                      <Ionicons
                        name={copiedWhich === 'sms' ? 'checkmark-circle' : 'copy-outline'}
                        size={14}
                        color={c.primary}
                      />
                      <Text style={[styles.copyBtnText, { color: c.primary }]}>
                        {copiedWhich === 'sms' ? 'Copied!' : 'Copy Bank SMS URL'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              </>
            ) : (
              <Animated.View
                style={{
                  gap: 12,
                  opacity: stepAnim,
                  transform: [
                    {
                      translateY: stepAnim.interpolate({
                        inputRange: [0, 1],
                        outputRange: [12, 0],
                      }),
                    },
                  ],
                }}
              >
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
                              : c.primary) + '16',
                        borderColor:
                          (feedbackBanner.tone === 'success'
                            ? c.success
                            : feedbackBanner.tone === 'warning'
                              ? c.warning
                              : c.primary) + '45',
                      },
                    ]}
                  >
                    <Ionicons
                      name={
                        feedbackBanner.tone === 'success'
                          ? 'checkmark-circle'
                          : feedbackBanner.tone === 'warning'
                            ? 'alert-circle'
                            : 'sparkles'
                      }
                      size={18}
                      color={
                        feedbackBanner.tone === 'success'
                          ? c.success
                          : feedbackBanner.tone === 'warning'
                            ? c.warning
                            : c.primary
                      }
                      style={styles.noticeIcon}
                    />
                    <Text style={[styles.noticeText, { color: c.text }]}>{feedbackBanner.text}</Text>
                  </View>
                )}

                {step === 1 && (
                  <View style={[styles.stepCard, { backgroundColor: c.fillSubtle, borderColor: c.border }]}>
                    <Text style={[styles.stepHeading, { color: c.text }]}>
                      1. Tap the Notification Access switch once
                    </Text>
                    <Text style={[styles.stepBody, { color: c.textMuted }]}>
                      We&apos;ll open Android&apos;s Notification Access screen directly. Tap{' '}
                      <Text style={{ fontWeight: '700', color: c.text }}>Expense Tracker</Text> and try turning the switch ON.
                    </Text>

                    <View style={[styles.visualHintBox, { backgroundColor: c.card, borderColor: c.border }]}>
                      <View style={styles.hintRow}>
                        <Ionicons name="information-circle-outline" size={16} color={c.highlight} />
                        <Text style={[styles.hintText, { color: c.textMuted }]}>
                          If Android pops up <Text style={{ fontWeight: '700', color: c.text }}>&quot;Restricted setting&quot;</Text>, tap <Text style={{ fontWeight: '700', color: c.text }}>OK</Text> and come straight back — we&apos;ll automatically move you to Step 2.
                        </Text>
                      </View>
                    </View>

                    <TouchableOpacity
                      onPress={handleStep1OpenAccess}
                      style={[styles.primaryBtn, { backgroundColor: c.primary }]}
                      accessibilityRole="button"
                    >
                      <Ionicons name="notifications-outline" size={17} color={c.onPrimary} />
                      <Text style={[styles.primaryBtnText, { color: c.onPrimary }]} numberOfLines={1}>
                        Open Notification Access
                      </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      onPress={() => animateStepTransition(2)}
                      style={styles.skipLink}
                      accessibilityRole="button"
                    >
                      <Text style={[styles.skipLinkText, { color: c.textMuted }]}>
                        Already saw &quot;Restricted setting&quot;? Jump to Step 2 →
                      </Text>
                    </TouchableOpacity>
                  </View>
                )}

                {step === 2 && (
                  <View style={[styles.stepCard, { backgroundColor: c.fillSubtle, borderColor: c.border }]}>
                    <Text style={[styles.stepHeading, { color: c.text }]}>
                      2. Trust Expense Tracker in App Info
                    </Text>
                    <Text style={[styles.stepBody, { color: c.textMuted }]}>
                      Follow these 3 quick taps after pressing the button below:
                    </Text>

                    <View style={[styles.mockupCard, { backgroundColor: c.card, borderColor: c.border }]}>
                      <View style={[styles.mockupTopBar, { borderBottomColor: c.border }]}>
                        <View style={styles.mockupLeft}>
                          <Ionicons name="arrow-back" size={15} color={c.textMuted} />
                          <Text style={[styles.mockupBarTitle, { color: c.text }]} numberOfLines={1}>
                            App info
                          </Text>
                        </View>
                        <View style={[styles.mockupDotsHighlight, { backgroundColor: c.primary + '25', borderColor: c.primary }]}>
                          <Ionicons name="ellipsis-vertical" size={15} color={c.primary} />
                        </View>
                      </View>

                      <View style={styles.mockupMenuPreview}>
                        <View style={[styles.mockupPopup, { backgroundColor: c.fillSubtle, borderColor: c.primary + '66' }]}>
                          <Ionicons name="shield-checkmark-outline" size={15} color={c.primary} />
                          <Text style={[styles.mockupPopupText, { color: c.text }]} numberOfLines={1}>
                            Allow restricted settings
                          </Text>
                        </View>
                      </View>

                      <View style={styles.miniSteps}>
                        <Text style={[styles.miniStepText, { color: c.textMuted }]}>
                          <Text style={{ fontWeight: '800', color: c.primary }}>A.</Text> Tap the{' '}
                          <Text style={{ fontWeight: '700', color: c.text }}>⋮ three dots</Text> in the top-right corner (on some phones, scroll to the bottom for &quot;Allow restricted settings&quot;).
                        </Text>
                        <Text style={[styles.miniStepText, { color: c.textMuted }]}>
                          <Text style={{ fontWeight: '800', color: c.primary }}>B.</Text> Tap{' '}
                          <Text style={{ fontWeight: '700', color: c.text }}>Allow restricted settings</Text> and confirm with your fingerprint or PIN.
                        </Text>
                        <Text style={[styles.miniStepText, { color: c.textMuted }]}>
                          <Text style={{ fontWeight: '800', color: c.primary }}>C.</Text> Press Back to return here — we&apos;ll advance to Step 3 automatically.
                        </Text>
                      </View>
                    </View>

                    <TouchableOpacity
                      onPress={handleStep2OpenAppInfo}
                      style={[styles.primaryBtn, { backgroundColor: c.primary }]}
                      accessibilityRole="button"
                    >
                      <Ionicons name="settings-outline" size={17} color={c.onPrimary} />
                      <Text style={[styles.primaryBtnText, { color: c.onPrimary }]} numberOfLines={1}>
                        Open App Info Now
                      </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      onPress={() => animateStepTransition(3)}
                      style={styles.skipLink}
                      accessibilityRole="button"
                    >
                      <Text style={[styles.skipLinkText, { color: c.textMuted }]}>
                        I&apos;ve allowed restricted settings → Continue to Step 3
                      </Text>
                    </TouchableOpacity>
                  </View>
                )}

                {step === 3 && (
                  <View style={[styles.stepCard, { backgroundColor: c.fillSubtle, borderColor: c.border }]}>
                    <Text style={[styles.stepHeading, { color: c.text }]}>
                      3. Enable &amp; Verify Permissions
                    </Text>
                    <Text style={[styles.stepBody, { color: c.textMuted }]}>
                      Both permissions verify automatically the moment you return to the app.
                    </Text>

                    <View style={[styles.permRow, { backgroundColor: c.card, borderColor: hasNotif ? c.success + '66' : c.border }]}>
                      <View style={styles.permLeft}>
                        <View style={[styles.permIcon, { backgroundColor: (hasNotif ? c.success : c.primary) + '1A' }]}>
                          <Ionicons
                            name={hasNotif ? 'checkmark-circle' : 'notifications-outline'}
                            size={18}
                            color={hasNotif ? c.success : c.primary}
                          />
                        </View>
                        <View style={styles.permTextWrap}>
                          <Text style={[styles.permTitle, { color: c.text }]} numberOfLines={1}>
                            UPI Notification Access
                          </Text>
                          <Text style={[styles.permSub, { color: hasNotif ? c.success : c.textMuted }]} numberOfLines={2}>
                            {hasNotif ? 'Verified & Active' : 'Required for GPay, PhonePe, Paytm'}
                          </Text>
                        </View>
                      </View>
                      {!hasNotif && (
                        <TouchableOpacity
                          onPress={handleStep3EnableNotif}
                          style={[styles.permBtn, { backgroundColor: c.primary }]}
                        >
                          <Text style={[styles.permBtnText, { color: c.onPrimary }]}>Enable</Text>
                        </TouchableOpacity>
                      )}
                    </View>

                    <View style={[styles.permRow, { backgroundColor: c.card, borderColor: hasSms ? c.success + '66' : c.border }]}>
                      <View style={styles.permLeft}>
                        <View style={[styles.permIcon, { backgroundColor: (hasSms ? c.success : c.accent) + '1A' }]}>
                          <Ionicons
                            name={hasSms ? 'checkmark-circle' : 'chatbubble-ellipses-outline'}
                            size={18}
                            color={hasSms ? c.success : c.accent}
                          />
                        </View>
                        <View style={styles.permTextWrap}>
                          <Text style={[styles.permTitle, { color: c.text }]} numberOfLines={1}>
                            Bank SMS Alerts
                          </Text>
                          <Text style={[styles.permSub, { color: hasSms ? c.success : c.textMuted }]} numberOfLines={2}>
                            {hasSms ? 'Verified & Active' : smsBlocked ? 'Blocked — open App Info' : 'Captures bank debit & credit SMS'}
                          </Text>
                        </View>
                      </View>
                      {!hasSms && (
                        <TouchableOpacity
                          onPress={() => (smsBlocked ? handleStep2OpenAppInfo() : void handleRequestSms())}
                          style={[styles.permBtn, { backgroundColor: c.accent }]}
                        >
                          <Text style={[styles.permBtnText, { color: c.onAccent }]}>
                            {smsBlocked ? 'App Info' : 'Allow'}
                          </Text>
                        </TouchableOpacity>
                      )}
                    </View>

                    {!hasNotif && (
                      <TouchableOpacity
                        onPress={() => animateStepTransition(2)}
                        style={styles.skipLink}
                        accessibilityRole="button"
                      >
                        <Text style={[styles.skipLinkText, { color: c.highlight }]}>
                          Switch still greyed out? Back to Step 2 (Trust App)
                        </Text>
                      </TouchableOpacity>
                    )}

                    {(hasNotif || hasSms) && (
                      <TouchableOpacity
                        onPress={onClose}
                        style={[styles.secondaryBtn, { borderColor: c.border, backgroundColor: c.card }]}
                        accessibilityRole="button"
                      >
                        <Text style={[styles.secondaryBtnText, { color: c.text }]}>Done for Now</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                )}

                {step === 4 && (
                  <View style={[styles.doneCard, { backgroundColor: c.success + '12', borderColor: c.success + '44' }]}>
                    <View style={[styles.doneIconCircle, { backgroundColor: c.success + '22' }]}>
                      <Ionicons name="checkmark-done" size={30} color={c.success} />
                    </View>
                    <Text style={[styles.doneTitle, { color: c.text }]}>Auto-Capture Verified!</Text>
                    <Text style={[styles.doneSub, { color: c.textMuted }]}>
                      UPI notifications and Bank SMS alerts are both active. OTPs and personal chats are always ignored — only financial transactions are recorded.
                    </Text>
                    <TouchableOpacity
                      onPress={onClose}
                      style={[styles.primaryBtn, { backgroundColor: c.success, width: '100%' }]}
                      accessibilityRole="button"
                    >
                      <Text style={[styles.primaryBtnText, { color: c.onSuccess }]}>Finish</Text>
                    </TouchableOpacity>
                  </View>
                )}
              </Animated.View>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
  },
  sheet: {
    width: '100%',
    maxWidth: 540,
    alignSelf: 'center',
    paddingTop: 10,
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: 14,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: 14,
    gap: 10,
  },
  headerTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  subtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  stepperWrap: {
    marginBottom: 14,
    gap: 10,
  },
  progressTrack: {
    height: 5,
    borderRadius: 999,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 999,
  },
  stepDotsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 6,
  },
  stepDotBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    minWidth: 0,
  },
  stepDot: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  stepDotNum: {
    fontSize: 11,
    fontWeight: '800',
  },
  stepDotLabel: {
    fontSize: 11.5,
    fontWeight: '700',
    flexShrink: 1,
  },
  scrollBody: {
    gap: 12,
    paddingBottom: 10,
  },
  noticeCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    borderWidth: 1,
    borderRadius: 16,
    padding: 12,
    gap: 10,
  },
  noticeIcon: {
    marginTop: 1,
    flexShrink: 0,
  },
  noticeText: {
    flex: 1,
    fontSize: 12.5,
    lineHeight: 18,
    fontWeight: '500',
  },
  stepCard: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 20,
    padding: 16,
    gap: 12,
  },
  stepHeading: {
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  stepBody: {
    fontSize: 13,
    lineHeight: 19,
  },
  visualHintBox: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 14,
    padding: 12,
  },
  hintRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  hintText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17.5,
  },
  mockupCard: {
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  mockupTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  mockupLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
    minWidth: 0,
  },
  mockupBarTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  mockupDotsHighlight: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  mockupMenuPreview: {
    alignItems: 'flex-end',
    paddingHorizontal: 12,
    paddingTop: 8,
  },
  mockupPopup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    maxWidth: '100%',
  },
  mockupPopupText: {
    fontSize: 12,
    fontWeight: '700',
    flexShrink: 1,
  },
  miniSteps: {
    padding: 12,
    gap: 6,
  },
  miniStepText: {
    fontSize: 12,
    lineHeight: 17,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 14,
    paddingVertical: 13,
    paddingHorizontal: 16,
  },
  primaryBtnText: {
    fontSize: 14,
    fontWeight: '800',
  },
  secondaryBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 11,
  },
  secondaryBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  skipLink: {
    alignItems: 'center',
    paddingVertical: 4,
  },
  skipLinkText: {
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
  },
  permRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
  permLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    minWidth: 0,
  },
  permTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  permIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  permTitle: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  permSub: {
    fontSize: 11.5,
    marginTop: 1,
  },
  permBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
    flexShrink: 0,
  },
  permBtnText: {
    fontSize: 12,
    fontWeight: '800',
  },
  doneCard: {
    borderRadius: 22,
    borderWidth: 1,
    padding: 22,
    alignItems: 'center',
    gap: 10,
  },
  doneIconCircle: {
    width: 58,
    height: 58,
    borderRadius: 29,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneTitle: {
    fontSize: 18,
    fontWeight: '900',
    textAlign: 'center',
  },
  doneSub: {
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
    marginBottom: 4,
  },
  codeBox: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    padding: 10,
    gap: 6,
  },
  codeLabel: {
    fontSize: 11,
    fontWeight: '700',
  },
  codeText: {
    fontSize: 11.5,
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
  },
  copyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 8,
    borderWidth: 1,
  },
  copyBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
});
