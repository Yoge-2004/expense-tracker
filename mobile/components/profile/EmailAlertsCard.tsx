/**
 * @file EmailAlertsCard.tsx
 * @description Compact Profile card summarizing Universal IMAP bank email alert sync status
 * and launching {@link ./modals/EmailAlertsModal}.
 */

import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText as Text } from '../primitives/ThemedText';
import { useAuth } from '../../context/auth/AuthContext';
import type { ThemeColors } from '../../constants/theme';
import { radius } from '../../constants/theme';
import { getEmailAlertStatus, type EmailAlertStatus } from '../../services/emailAlerts';
import { EmailAlertsModal } from './modals/EmailAlertsModal';

interface EmailAlertsCardProps {
  colors: ThemeColors;
}

export const EmailAlertsCard: React.FC<EmailAlertsCardProps> = ({ colors: c }) => {
  const { userId } = useAuth();
  const [status, setStatus] = useState<EmailAlertStatus | null>(null);
  const [modalVisible, setModalVisible] = useState(false);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    getEmailAlertStatus(userId)
      .then((res) => { if (active) setStatus(res); })
      .catch(() => {});
    return () => { active = false; };
  }, [userId]);

  const subtitle = status?.connected
    ? `${status.emailAddress} · ${status.alertsCapturedTotal} captured`
    : 'Connect Gmail, Outlook, Yahoo, iCloud, or Zoho (IMAP)';

  return (
    <>
      <Pressable
        onPress={() => setModalVisible(true)}
        style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}
        accessibilityRole="button"
        accessibilityLabel="Configure email transaction alerts"
      >
        <View style={[styles.iconWrap, { backgroundColor: status?.connected ? c.success + '22' : c.surface }]}>
          <Ionicons
            name="mail-outline"
            size={20}
            color={status?.connected ? c.success : c.primary}
          />
        </View>
        <View style={styles.body}>
          <Text style={[styles.title, { color: c.text }]}>Email transaction alerts (IMAP)</Text>
          <Text style={[styles.subtitle, { color: c.textMuted }]} numberOfLines={1}>
            {subtitle}
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
      </Pressable>

      <EmailAlertsModal
        visible={modalVisible}
        userId={userId}
        colors={c}
        status={status}
        onClose={() => setModalVisible(false)}
        onStatusChange={setStatus}
      />
    </>
  );
};

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: radius.lg,
    borderWidth: 1,
    marginBottom: 12,
  },
  iconWrap: {
    width: 38,
    height: 38,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontSize: 14.5,
    fontWeight: '600',
  },
  subtitle: {
    fontSize: 12.5,
  },
});
