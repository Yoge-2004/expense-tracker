/**
 * @file EmailAlertGuideCard.tsx
 * @description Optional collapsible step-by-step App Password setup guide per email provider.
 */

import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText as Text } from '../../primitives/ThemedText';
import type { ThemeColors } from '../../../constants/theme';
import { radius } from '../../../constants/theme';
import type { ImapProviderPreset } from '../../../services/emailAlerts';

const PROVIDER_STEPS: Record<ImapProviderPreset['id'], string[]> = {
  gmail: [
    'Open Google Account -> Security and enable 2-Step Verification.',
    'Search "App passwords", create one named "Expense Tracker".',
    'Paste the 16-character App Password below (spaces are okay).',
    'Sync runs read-only on your bank alerts without marking emails read.',
  ],
  outlook: [
    'Open Microsoft Account -> Security -> Advanced security options.',
    'Enable Two-step verification, then select Create a new app password.',
    'Paste the generated password below with host outlook.office365.com.',
  ],
  yahoo: [
    'Open Yahoo Account Security and turn on Two-step verification.',
    'Select Generate app password -> Other app -> "Expense Tracker".',
    'Paste the password below using host imap.mail.yahoo.com.',
  ],
  icloud: [
    'Sign in at account.apple.com -> Sign-In and Security.',
    'Open App-Specific Passwords and generate one for Expense Tracker.',
    'Paste it below with host imap.mail.me.com on port 993.',
  ],
  zoho: [
    'Open Zoho Mail Settings -> Mail Accounts -> enable IMAP Access.',
    'If MFA is on, generate an App-Specific Password in Zoho Security.',
    'Paste it below using host imap.zoho.in (or your region host).',
  ],
  custom: [
    'Enable IMAP access in your email provider security settings.',
    'Generate an App Password if your provider uses 2FA.',
    'Enter your public TLS IMAP hostname and port (typically 993).',
  ],
};

interface EmailAlertGuideCardProps {
  presetId: ImapProviderPreset['id'];
  providerLabel: string;
  colors: ThemeColors;
}

export const EmailAlertGuideCard: React.FC<EmailAlertGuideCardProps> = ({
  presetId,
  providerLabel,
  colors: c,
}) => {
  const [expanded, setExpanded] = useState(false);
  const steps = PROVIDER_STEPS[presetId];

  return (
    <View style={[styles.wrap, { backgroundColor: c.surface, borderColor: c.border }]}>
      <Pressable
        onPress={() => setExpanded((prev) => !prev)}
        style={styles.header}
        accessibilityRole="button"
        accessibilityState={{ expanded }}
      >
        <View style={styles.headerLeft}>
          <Ionicons name="help-circle-outline" size={16} color={c.primary} />
          <Text style={[styles.headerText, { color: c.text }]}>
            How to set up {providerLabel} (optional)
          </Text>
        </View>
        <Ionicons
          name={expanded ? 'chevron-up' : 'chevron-down'}
          size={16}
          color={c.textMuted}
        />
      </Pressable>
      {expanded && (
        <View style={styles.steps}>
          {steps.map((step, idx) => (
            <Text key={idx} style={[styles.stepText, { color: c.textMuted }]}>
              {idx + 1}. {step}
            </Text>
          ))}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: {
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  headerText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  steps: {
    marginTop: 8,
    gap: 4,
  },
  stepText: {
    fontSize: 12,
    lineHeight: 17,
  },
});
