/**
 * @file EmailAlertsModal.tsx
 * @description Theme-aware modal for configuring Universal IMAP email transaction alert sync.
 */

import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText as Text, ThemedTextInput as TextInput } from '../../primitives/ThemedText';
import { AnimatedSheetModal } from '../../ui/motion/AnimatedSheetModal';
import { ModalHeader } from '../../ui/ModalHeader';
import type { ThemeColors } from '../../../constants/theme';
import { radius } from '../../../constants/theme';
import {
  connectEmailAlerts,
  disconnectEmailAlerts,
  IMAP_PROVIDER_PRESETS,
  syncEmailAlertsNow,
  type EmailAlertStatus,
  type ImapProviderPreset,
} from '../../../services/emailAlerts';
import { ApiError } from '../../../services/api';
import { EmailAlertGuideCard } from './EmailAlertGuideCard';

interface EmailAlertsModalProps {
  visible: boolean;
  userId: number | string | null;
  colors: ThemeColors;
  status: EmailAlertStatus | null;
  onClose: () => void;
  onStatusChange: (next: EmailAlertStatus) => void;
}

const DISCONNECTED_STATUS: EmailAlertStatus = {
  connected: false,
  enabled: false,
  emailAddress: null,
  imapHost: null,
  imapPort: null,
  lastSyncedAt: null,
  lastSyncError: null,
  alertsCapturedTotal: 0,
};

export const EmailAlertsModal: React.FC<EmailAlertsModalProps> = ({
  visible,
  userId,
  colors: c,
  status,
  onClose,
  onStatusChange,
}) => {
  const [presetId, setPresetId] = useState<ImapProviderPreset['id']>('gmail');
  const [emailAddress, setEmailAddress] = useState('');
  const [imapHost, setImapHost] = useState('imap.gmail.com');
  const [imapPort, setImapPort] = useState('993');
  const [appPassword, setAppPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [isError, setIsError] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setFeedback(null);
    setIsError(false);
    setAppPassword('');
    if (status?.connected) {
      setEmailAddress(status.emailAddress ?? '');
      setImapHost(status.imapHost ?? 'imap.gmail.com');
      setImapPort(String(status.imapPort ?? 993));
      const matched = IMAP_PROVIDER_PRESETS.find((p) => p.host === status.imapHost);
      setPresetId(matched?.id ?? 'custom');
    }
  }, [visible, status]);

  const activePreset = IMAP_PROVIDER_PRESETS.find((p) => p.id === presetId) ?? IMAP_PROVIDER_PRESETS[0];

  const handleSelectPreset = (preset: ImapProviderPreset) => {
    setPresetId(preset.id);
    if (preset.host) setImapHost(preset.host);
    setImapPort(String(preset.port));
  };

  const handleSave = async () => {
    if (!userId) return;
    if (!emailAddress.trim() || !imapHost.trim() || appPassword.trim().length < 4) {
      setIsError(true);
      setFeedback('Enter your email address, IMAP host, and App Password.');
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const updated = await connectEmailAlerts(userId, {
        emailAddress: emailAddress.trim(),
        imapHost: imapHost.trim(),
        imapPort: Number(imapPort) || 993,
        appPassword: appPassword.trim(),
        enabled: true,
      });
      onStatusChange(updated);
      setAppPassword('');
      setIsError(false);
      setFeedback('Connected. Read-only IMAP bank alert sync is active.');
    } catch (e: unknown) {
      setIsError(true);
      setFeedback(e instanceof ApiError ? e.message : 'Could not save IMAP connection.');
    } finally {
      setBusy(false);
    }
  };

  const handleSyncNow = async () => {
    if (!userId) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await syncEmailAlertsNow(userId);
      setIsError(Boolean(res.error));
      setFeedback(
        res.error
          ? res.error
          : `Scanned ${res.messagesScanned} emails · recorded ${res.transactionsRecorded} · skipped ${res.duplicatesSkipped}.`
      );
      onStatusChange({
        ...(status ?? DISCONNECTED_STATUS),
        connected: true,
        enabled: true,
        lastSyncedAt: res.syncedAt,
        lastSyncError: res.error,
        alertsCapturedTotal: (status?.alertsCapturedTotal ?? 0) + res.transactionsRecorded,
      });
    } catch (e: unknown) {
      setIsError(true);
      setFeedback(e instanceof ApiError ? e.message : 'Sync failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleDisconnect = async () => {
    if (!userId) return;
    setBusy(true);
    try {
      await disconnectEmailAlerts(userId);
      onStatusChange(DISCONNECTED_STATUS);
      setEmailAddress('');
      setAppPassword('');
      setIsError(false);
      setFeedback('Disconnected and removed stored credentials.');
    } catch (e: unknown) {
      setIsError(true);
      setFeedback(e instanceof ApiError ? e.message : 'Could not disconnect.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AnimatedSheetModal visible={visible} onClose={onClose} sheetStyle={[styles.sheet, { backgroundColor: c.card }]}>
      <ModalHeader title="Email Transaction Alerts" subtitle="Read-only IMAP for sub-₹500 bank alerts" colors={c} onClose={onClose} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.chipRow}>
          {IMAP_PROVIDER_PRESETS.map((preset) => {
            const active = preset.id === presetId;
            return (
              <Pressable
                key={preset.id}
                onPress={() => handleSelectPreset(preset)}
                style={[styles.chip, { backgroundColor: active ? c.primary : c.surface, borderColor: active ? c.primary : c.border }]}
              >
                <Text style={[styles.chipText, { color: active ? c.onPrimary : c.text }]}>{preset.label}</Text>
              </Pressable>
            );
          })}
        </View>
        <Text style={[styles.hint, { color: c.textMuted }]}>{activePreset.hint}</Text>
        <EmailAlertGuideCard presetId={activePreset.id} providerLabel={activePreset.label} colors={c} />

        <TextInput
          value={emailAddress}
          onChangeText={setEmailAddress}
          placeholder="Email address"
          placeholderTextColor={c.textMuted}
          keyboardType="email-address"
          autoCapitalize="none"
          style={[styles.input, { backgroundColor: c.inputBg, borderColor: c.border, color: c.text }]}
        />
        <View style={styles.row}>
          <TextInput
            value={imapHost}
            onChangeText={setImapHost}
            placeholder="IMAP host"
            placeholderTextColor={c.textMuted}
            autoCapitalize="none"
            style={[styles.input, styles.hostInput, { backgroundColor: c.inputBg, borderColor: c.border, color: c.text }]}
          />
          <TextInput
            value={imapPort}
            onChangeText={setImapPort}
            placeholder="993"
            placeholderTextColor={c.textMuted}
            keyboardType="number-pad"
            style={[styles.input, styles.portInput, { backgroundColor: c.inputBg, borderColor: c.border, color: c.text }]}
          />
        </View>
        <TextInput
          value={appPassword}
          onChangeText={setAppPassword}
          placeholder="App Password (encrypted at rest)"
          placeholderTextColor={c.textMuted}
          secureTextEntry
          style={[styles.input, { backgroundColor: c.inputBg, borderColor: c.border, color: c.text }]}
        />

        {feedback && (
          <Text style={[styles.feedback, { color: isError ? c.danger : c.success }]}>{feedback}</Text>
        )}

        <Pressable
          onPress={handleSave}
          disabled={busy}
          style={[styles.primaryBtn, { backgroundColor: c.primary, opacity: busy ? 0.7 : 1 }]}
        >
          {busy ? <ActivityIndicator size="small" color={c.onPrimary} /> : <Text style={[styles.primaryBtnText, { color: c.onPrimary }]}>{status?.connected ? 'Update Connection' : 'Connect Mailbox'}</Text>}
        </Pressable>

        {status?.connected && (
          <View style={styles.actionRow}>
            <Pressable onPress={handleSyncNow} disabled={busy} style={[styles.secondaryBtn, { backgroundColor: c.surface, borderColor: c.border }]}>
              <Ionicons name="refresh-outline" size={16} color={c.text} />
              <Text style={[styles.secondaryBtnText, { color: c.text }]}>Sync Now</Text>
            </Pressable>
            <Pressable onPress={handleDisconnect} disabled={busy} style={[styles.secondaryBtn, { backgroundColor: c.surface, borderColor: c.danger }]}>
              <Ionicons name="unlink-outline" size={16} color={c.danger} />
              <Text style={[styles.secondaryBtnText, { color: c.danger }]}>Disconnect</Text>
            </Pressable>
          </View>
        )}
      </ScrollView>
    </AnimatedSheetModal>
  );
};

const styles = StyleSheet.create({
  sheet: { maxHeight: '86%', borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl },
  content: { padding: 16, gap: 10 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.sm, borderWidth: 1 },
  chipText: { fontSize: 12.5, fontWeight: '600' },
  hint: { fontSize: 12, marginBottom: 2 },
  row: { flexDirection: 'row', gap: 8 },
  hostInput: { flex: 1 },
  portInput: { width: 78 },
  input: { borderWidth: 1, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 11, fontSize: 14 },
  feedback: { fontSize: 12.5, fontWeight: '500' },
  primaryBtn: { borderRadius: radius.md, paddingVertical: 13, alignItems: 'center', marginTop: 4 },
  primaryBtnText: { fontSize: 14.5, fontWeight: '700' },
  actionRow: { flexDirection: 'row', gap: 8, marginTop: 2 },
  secondaryBtn: { flex: 1, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderRadius: radius.md, paddingVertical: 11 },
  secondaryBtnText: { fontSize: 13.5, fontWeight: '600' },
});
