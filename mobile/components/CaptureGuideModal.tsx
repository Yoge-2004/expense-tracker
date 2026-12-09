/**
 * @file CaptureGuideModal.tsx
 * @description Guided step-by-step setup modal for Android 13+ Restricted Settings & SMS/Notification
 * Access, plus iPhone Apple Shortcuts & Clipboard automatic capture workflows.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Modal, Platform, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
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

export function CaptureGuideModal({
  visible,
  onClose,
  onStatusChange,
  colors: c,
  initialReturnedRestricted = false,
}: CaptureGuideModalProps) {
  const insets = useSafeAreaInsets();
  const [hasNotif, setHasNotif] = useState(false);
  const [hasSms, setHasSms] = useState(false);
  const [smsBlocked, setSmsBlocked] = useState(false);
  const [restrictedPossible, setRestrictedPossible] = useState(false);
  const [sawRestrictedBounce, setSawRestrictedBounce] = useState(false);
  const [visitedAccessOnce, setVisitedAccessOnce] = useState(false);
  const [copiedWhich, setCopiedWhich] = useState<'pay' | 'sms' | null>(null);
  const waitingForAccess = useRef(false);

  const refreshAndroidStatus = useCallback(async () => {
    if (Platform.OS !== 'android') return;
    const notifOk = isNotificationAccessGranted();
    const smsOk = await hasSmsPermission();
    const diag = getCaptureDiagnostics();
    setHasNotif(notifOk);
    setHasSms(smsOk);
    if (smsOk) setSmsBlocked(false);
    setRestrictedPossible(diag.restrictedSettingsPossible);
    if (waitingForAccess.current) {
      waitingForAccess.current = false;
      if (!notifOk) {
        setSawRestrictedBounce(true);
      }
    }
    onStatusChange?.();
  }, [onStatusChange]);

  useEffect(() => {
    if (!visible) return;
    const timer = setTimeout(() => {
      void refreshAndroidStatus();
    }, 0);
    return () => clearTimeout(timer);
  }, [visible, refreshAndroidStatus]);

  useEffect(() => {
    if (!visible || Platform.OS !== 'android') return;
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active') {
        void refreshAndroidStatus();
      }
    });
    return () => sub.remove();
  }, [visible, refreshAndroidStatus]);

  const handleOpenNotifSettings = useCallback(() => {
    setCapturePaused(false);
    waitingForAccess.current = true;
    setVisitedAccessOnce(true);
    openCaptureAccessSettings();
  }, []);

  const handleOpenAppInfo = useCallback(() => {
    openCaptureAppInfo();
  }, []);

  const handleRequestSms = useCallback(async () => {
    setCapturePaused(false);
    const status = await requestSmsPermissionWithStatus();
    if (status === 'granted') {
      setHasSms(true);
      setSmsBlocked(false);
      onStatusChange?.();
    } else if (status === 'blocked') {
      setSmsBlocked(true);
    }
  }, [onStatusChange]);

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
  const hasVisitedAccess = initialReturnedRestricted || visitedAccessOnce;
  const showRestrictedSteps = !isIos && (restrictedPossible || initialReturnedRestricted || sawRestrictedBounce || smsBlocked);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={[styles.sheet, { backgroundColor: c.card, borderColor: c.border, paddingBottom: Math.max(20, insets.bottom + 12) }]}>
          <View style={[styles.handle, { backgroundColor: c.border }]} />
          <View style={styles.header}>
            <View style={styles.headerTextWrap}>
              <Text style={[styles.title, { color: c.text }]}>
                {isIos ? 'iPhone Transaction Capture' : 'Guided Auto-Capture Setup'}
              </Text>
              <Text style={[styles.subtitle, { color: c.textMuted }]}>
                {isIos
                  ? 'Apple Shortcuts + Instant Clipboard Detection'
                  : 'One-time Android setup to capture bank SMS & UPI alerts'}
              </Text>
            </View>
            <TouchableOpacity
              onPress={onClose}
              style={[styles.closeBtn, { backgroundColor: c.inputBg, borderColor: c.border }]}
              accessibilityRole="button"
              accessibilityLabel="Close capture setup guide"
            >
              <Ionicons name="close" size={18} color={c.textMuted} />
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollBody}>
            {isIos ? (
              <>
                <View style={[styles.noticeCard, { backgroundColor: c.inputBg, borderColor: c.border }]}>
                  <Ionicons name="lock-closed-outline" size={18} color={c.primary} style={styles.noticeIcon} />
                  <Text style={[styles.noticeText, { color: c.text }]}>
                    iPhone keeps SMS and other apps&apos; notifications private so no third-party app can read them in the background. You can still log payments effortlessly using an <Text style={{ fontWeight: '700' }}>Apple Shortcut Automation</Text> or <Text style={{ fontWeight: '700' }}>Copy & Open</Text>.
                  </Text>
                </View>

                <View style={[styles.stepCard, { backgroundColor: c.inputBg, borderColor: c.border }]}>
                  <Text style={[styles.stepHeading, { color: c.text }]}>Option A · Apple Pay / SMS Shortcut (Recommended)</Text>
                  <Text style={[styles.stepBody, { color: c.textMuted }]}>
                    1. Open the built-in <Text style={{ fontWeight: '700', color: c.text }}>Shortcuts</Text> app {'>'} <Text style={{ fontWeight: '700', color: c.text }}>Automation</Text> {'>'} tap <Text style={{ fontWeight: '700', color: c.text }}>+</Text>.{'\n'}
                    2. Pick <Text style={{ fontWeight: '700', color: c.text }}>Transaction</Text> (Apple Wallet/Pay) or <Text style={{ fontWeight: '700', color: c.text }}>Message</Text> (from your bank), choose <Text style={{ fontWeight: '700', color: c.text }}>Run Immediately</Text>.{'\n'}
                    3. Add the <Text style={{ fontWeight: '700', color: c.text }}>Open URLs</Text> action and paste one of the templates below (replace placeholders with Shortcut variables):
                  </Text>

                  <View style={[styles.codeBox, { backgroundColor: c.bg, borderColor: c.border }]}>
                    <Text style={[styles.codeLabel, { color: c.textMuted }]}>Apple Pay Transaction Automation</Text>
                    <Text style={[styles.codeText, { color: c.text }]} numberOfLines={2}>{IOS_TRANSACTION_URL}</Text>
                    <TouchableOpacity
                      onPress={() => void handleCopyUrl('pay', IOS_TRANSACTION_URL)}
                      style={[styles.copyBtn, { backgroundColor: c.primary + '20', borderColor: c.primary + '55' }]}
                      accessibilityRole="button"
                    >
                      <Ionicons name={copiedWhich === 'pay' ? 'checkmark-circle' : 'copy-outline'} size={14} color={c.primary} />
                      <Text style={[styles.copyBtnText, { color: c.primary }]}>
                        {copiedWhich === 'pay' ? 'Copied!' : 'Copy Apple Pay URL'}
                      </Text>
                    </TouchableOpacity>
                  </View>

                  <View style={[styles.codeBox, { backgroundColor: c.bg, borderColor: c.border, marginTop: 10 }]}>
                    <Text style={[styles.codeLabel, { color: c.textMuted }]}>Bank SMS Automation</Text>
                    <Text style={[styles.codeText, { color: c.text }]} numberOfLines={2}>{IOS_SMS_URL}</Text>
                    <TouchableOpacity
                      onPress={() => void handleCopyUrl('sms', IOS_SMS_URL)}
                      style={[styles.copyBtn, { backgroundColor: c.primary + '20', borderColor: c.primary + '55' }]}
                      accessibilityRole="button"
                    >
                      <Ionicons name={copiedWhich === 'sms' ? 'checkmark-circle' : 'copy-outline'} size={14} color={c.primary} />
                      <Text style={[styles.copyBtnText, { color: c.primary }]}>
                        {copiedWhich === 'sms' ? 'Copied!' : 'Copy Bank SMS URL'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>

                <View style={[styles.stepCard, { backgroundColor: c.inputBg, borderColor: c.border }]}>
                  <Text style={[styles.stepHeading, { color: c.text }]}>Option B · Instant Clipboard Auto-Detect</Text>
                  <Text style={[styles.stepBody, { color: c.textMuted }]}>
                    Copy any bank debit or credit SMS message and switch back to Expense Tracker — the app automatically detects the amount, merchant, and account digits for 1-tap logging.
                  </Text>
                </View>
              </>
            ) : (
              <>
                <View style={styles.statusRow}>
                  <View style={[styles.statusChip, { backgroundColor: hasNotif ? c.success + '18' : c.inputBg, borderColor: hasNotif ? c.success : c.border }]}>
                    <Ionicons name={hasNotif ? 'checkmark-circle' : 'notifications-outline'} size={15} color={hasNotif ? c.success : c.textMuted} />
                    <Text style={[styles.statusText, { color: hasNotif ? c.success : c.text }]}>
                      UPI Notifications: {hasNotif ? 'On' : 'Off'}
                    </Text>
                  </View>
                  <View style={[styles.statusChip, { backgroundColor: hasSms ? c.success + '18' : c.inputBg, borderColor: hasSms ? c.success : c.border }]}>
                    <Ionicons name={hasSms ? 'checkmark-circle' : 'chatbubble-ellipses-outline'} size={15} color={hasSms ? c.success : c.textMuted} />
                    <Text style={[styles.statusText, { color: hasSms ? c.success : c.text }]}>
                      Bank SMS: {hasSms ? 'On' : 'Off'}
                    </Text>
                  </View>
                </View>

                {showRestrictedSteps ? (
                  <View style={[styles.noticeCard, { backgroundColor: c.primary + '14', borderColor: c.primary + '55' }]}>
                    <Ionicons name="shield-half-outline" size={18} color={c.primary} style={styles.noticeIcon} />
                    <Text style={[styles.noticeText, { color: c.text }]}>
                      <Text style={{ fontWeight: '700' }}>Android 13+ Restricted Setting detected:</Text> Because this APK was installed directly (outside Google Play), Android greys out Notification Access and blocks SMS until you unlock &quot;Allow restricted settings&quot; in App Info.
                    </Text>
                  </View>
                ) : null}

                {showRestrictedSteps ? (
                  <>
                    <View style={[styles.stepCard, { backgroundColor: c.inputBg, borderColor: c.border }]}>
                      <View style={styles.stepTitleRow}>
                        <View style={[styles.stepBadge, { backgroundColor: hasNotif || hasVisitedAccess ? c.success : c.primary }]}>
                          <Text style={[styles.stepBadgeText, { color: '#FFF' }]}>1</Text>
                        </View>
                        <Text style={[styles.stepHeading, { color: c.text }]}>Tap Notification Access once</Text>
                      </View>
                      <Text style={[styles.stepBody, { color: c.textMuted }]}>
                        Tap the button below and try toggling <Text style={{ fontWeight: '700', color: c.text }}>Expense Tracker transaction capture</Text>. If Android shows &quot;Restricted setting&quot;, press OK and come back — this makes the hidden unlock option appear in Step 2.
                      </Text>
                      {!hasNotif && (
                        <TouchableOpacity
                          onPress={handleOpenNotifSettings}
                          style={[styles.actionBtn, { backgroundColor: hasVisitedAccess ? c.card : c.primary, borderColor: c.primary }]}
                          accessibilityRole="button"
                        >
                          <Ionicons name="notifications-outline" size={16} color={hasVisitedAccess ? c.primary : c.onPrimary} />
                          <Text style={[styles.actionBtnText, { color: hasVisitedAccess ? c.primary : c.onPrimary }]}>
                            {hasVisitedAccess ? 'Open Notification Access Again' : 'Open Notification Access'}
                          </Text>
                        </TouchableOpacity>
                      )}
                    </View>

                    <View style={[styles.stepCard, { backgroundColor: c.inputBg, borderColor: c.border }]}>
                      <View style={styles.stepTitleRow}>
                        <View style={[styles.stepBadge, { backgroundColor: hasNotif ? c.success : c.primary }]}>
                          <Text style={[styles.stepBadgeText, { color: '#FFF' }]}>2</Text>
                        </View>
                        <Text style={[styles.stepHeading, { color: c.text }]}>Allow restricted settings in App Info</Text>
                      </View>
                      <Text style={[styles.stepBody, { color: c.textMuted }]}>
                        Tap <Text style={{ fontWeight: '700', color: c.text }}>Open App Info</Text> below, tap the <Text style={{ fontWeight: '700', color: c.text }}>⋮ three-dot menu</Text> in the top-right corner, choose <Text style={{ fontWeight: '700', color: c.text }}>Allow restricted settings</Text>, and verify with your PIN or fingerprint.
                      </Text>
                      <TouchableOpacity
                        onPress={handleOpenAppInfo}
                        style={[styles.actionBtn, { backgroundColor: hasVisitedAccess && !hasNotif ? c.primary : c.card, borderColor: c.primary }]}
                        accessibilityRole="button"
                      >
                        <Ionicons name="settings-outline" size={16} color={hasVisitedAccess && !hasNotif ? c.onPrimary : c.primary} />
                        <Text style={[styles.actionBtnText, { color: hasVisitedAccess && !hasNotif ? c.onPrimary : c.primary }]}>
                          Open App Info (⋮ Menu at Top Right)
                        </Text>
                      </TouchableOpacity>
                    </View>

                    <View style={[styles.stepCard, { backgroundColor: c.inputBg, borderColor: c.border }]}>
                      <View style={styles.stepTitleRow}>
                        <View style={[styles.stepBadge, { backgroundColor: hasNotif && hasSms ? c.success : c.primary }]}>
                          <Text style={[styles.stepBadgeText, { color: '#FFF' }]}>3</Text>
                        </View>
                        <Text style={[styles.stepHeading, { color: c.text }]}>Switch on Notification Access &amp; SMS</Text>
                      </View>
                      <Text style={[styles.stepBody, { color: c.textMuted }]}>
                        Now Android will let you toggle Notification Access on and allow Bank SMS reading cleanly.
                      </Text>
                      <View style={styles.dualBtnRow}>
                        {!hasNotif && (
                          <TouchableOpacity
                            onPress={handleOpenNotifSettings}
                            style={[styles.actionBtn, { flex: 1, backgroundColor: c.primary, borderColor: c.primary }]}
                            accessibilityRole="button"
                          >
                            <Text style={[styles.actionBtnText, { color: c.onPrimary }]}>Enable Notifications</Text>
                          </TouchableOpacity>
                        )}
                        {!hasSms && (
                          <TouchableOpacity
                            onPress={() => void handleRequestSms()}
                            style={[styles.actionBtn, { flex: 1, backgroundColor: c.card, borderColor: c.primary }]}
                            accessibilityRole="button"
                          >
                            <Text style={[styles.actionBtnText, { color: c.primary }]}>
                              {smsBlocked ? 'Retry / Open Permissions' : 'Allow Bank SMS'}
                            </Text>
                          </TouchableOpacity>
                        )}
                      </View>
                    </View>
                  </>
                ) : (
                  <View style={[styles.stepCard, { backgroundColor: c.inputBg, borderColor: c.border }]}>
                    <Text style={[styles.stepHeading, { color: c.text }]}>Enable Automatic Detection</Text>
                    <Text style={[styles.stepBody, { color: c.textMuted }]}>
                      Turn on both permissions so bank SMS alerts and UPI payment notifications (Google Pay, PhonePe, Paytm, CRED) record accurately. OTPs and personal chats are always ignored.
                    </Text>
                    <View style={styles.dualBtnRow}>
                      {!hasSms && (
                        <TouchableOpacity
                          onPress={() => void handleRequestSms()}
                          style={[styles.actionBtn, { flex: 1, backgroundColor: c.card, borderColor: c.primary }]}
                          accessibilityRole="button"
                        >
                          <Text style={[styles.actionBtnText, { color: c.primary }]}>Allow Bank SMS</Text>
                        </TouchableOpacity>
                      )}
                      {!hasNotif && (
                        <TouchableOpacity
                          onPress={handleOpenNotifSettings}
                          style={[styles.actionBtn, { flex: 1, backgroundColor: c.primary, borderColor: c.primary }]}
                          accessibilityRole="button"
                        >
                          <Text style={[styles.actionBtnText, { color: c.onPrimary }]}>Notification Access</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  </View>
                )}

                <View style={[styles.stepCard, { backgroundColor: c.inputBg, borderColor: c.border }]}>
                  <Text style={[styles.stepHeading, { color: c.text }]}>Why do queued alerts sync when opening the app?</Text>
                  <Text style={[styles.stepBody, { color: c.textMuted }]}>
                    If Android keeps the app alive in background memory, captured alerts sync right away. When Android suspends or force-closes the app to save battery (or you are offline), the native listener queues only financial texts safely on-device and records them with ML categorization as soon as the app wakes.
                  </Text>
                </View>
              </>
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
    backgroundColor: 'rgba(0,0,0,0.62)',
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: 1,
    maxHeight: '88%',
    paddingHorizontal: 18,
    paddingTop: 10,
  },
  handle: {
    width: 42,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: 12,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  headerTextWrap: {
    flex: 1,
    marginRight: 10,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollBody: {
    gap: 12,
    paddingBottom: 10,
  },
  statusRow: {
    flexDirection: 'row',
    gap: 10,
  },
  statusChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  statusText: {
    fontSize: 12,
    fontWeight: '600',
  },
  noticeCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
    gap: 10,
  },
  noticeIcon: {
    marginTop: 2,
  },
  noticeText: {
    flex: 1,
    fontSize: 12.5,
    lineHeight: 18,
  },
  stepCard: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 13,
    gap: 8,
  },
  stepTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  stepBadge: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBadgeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  stepHeading: {
    fontSize: 14,
    fontWeight: '700',
    flex: 1,
  },
  stepBody: {
    fontSize: 12.5,
    lineHeight: 18.5,
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    borderRadius: 10,
    borderWidth: 1,
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginTop: 2,
  },
  actionBtnText: {
    fontSize: 13,
    fontWeight: '600',
  },
  dualBtnRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 2,
  },
  codeBox: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
    gap: 6,
  },
  codeLabel: {
    fontSize: 11,
    fontWeight: '600',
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
    fontWeight: '600',
  },
});
