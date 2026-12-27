/**
 * @file CaptureGuideIosView.tsx
 * @description iPhone Apple Shortcuts and SMS automation setup instructions for CaptureGuideModal.
 */

import React from 'react';
import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText as Text } from '../primitives/ThemedText';
import { PressScale } from '../ui';
import { type ThemeColors } from '../../constants/theme';
import { styles } from './captureGuideStyles';

const IOS_TRANSACTION_URL = 'expensetracker://capture?amount=Amount&merchant=Merchant&direction=DEBIT';
const IOS_SMS_URL = 'expensetracker://capture?text=Shortcut%20Input';

interface CaptureGuideIosViewProps {
  colors: ThemeColors;
  primaryInk: string;
  copiedWhich: 'pay' | 'sms' | null;
  onCopyUrl: (kind: 'pay' | 'sms', value: string) => void;
}

/** Renders iPhone Shortcuts deep-link automation instructions with one-tap URL copy buttons. */
export function CaptureGuideIosView({
  colors: c,
  primaryInk,
  copiedWhich,
  onCopyUrl,
}: CaptureGuideIosViewProps) {
  return (
    <View style={styles.iosWrap}>
      <View style={[styles.noticeCard, { backgroundColor: c.inputBg }]}>
        <Ionicons name="lock-closed-outline" size={18} color={primaryInk} style={styles.noticeIcon} />
        <Text style={[styles.noticeText, { color: c.text }]}>
          iPhone keeps SMS and other apps&apos; notifications private. Log payments automatically using an{' '}
          <Text style={{ fontWeight: '700' }}>Apple Shortcut Automation</Text> or{' '}
          <Text style={{ fontWeight: '700' }}>Copy &amp; Open</Text>.
        </Text>
      </View>

      <View style={[styles.stepCard, { backgroundColor: c.inputBg }]}>
        <Text style={[styles.stepHeading, { color: c.text }]}>Apple Pay or SMS Shortcut</Text>
        <Text style={[styles.stepBody, { color: c.textMuted }]}>
          1. Open <Text style={{ fontWeight: '700', color: c.text }}>Shortcuts</Text> →{' '}
          <Text style={{ fontWeight: '700', color: c.text }}>Automation</Text> → tap <Text style={{ fontWeight: '700', color: c.text }}>+</Text>.{'\n'}
          2. Pick <Text style={{ fontWeight: '700', color: c.text }}>Transaction</Text> or{' '}
          <Text style={{ fontWeight: '700', color: c.text }}>Message</Text> → select{' '}
          <Text style={{ fontWeight: '700', color: c.text }}>Run Immediately</Text>.{'\n'}
          3. Add <Text style={{ fontWeight: '700', color: c.text }}>Open URLs</Text> and paste one of these:
        </Text>

        {(
          [
            { id: 'pay' as const, label: 'Apple Pay automation', url: IOS_TRANSACTION_URL },
            { id: 'sms' as const, label: 'Bank SMS automation', url: IOS_SMS_URL },
          ] as const
        ).map((entry) => (
          <View key={entry.id} style={[styles.codeBox, { backgroundColor: c.surface }]}>
            <Text style={[styles.codeLabel, { color: c.textMuted }]}>{entry.label}</Text>
            <Text style={[styles.codeText, { color: c.text }]} numberOfLines={2}>
              {entry.url}
            </Text>
            <PressScale
              onPress={() => onCopyUrl(entry.id, entry.url)}
              haptic="light"
              style={[styles.copyBtn, { backgroundColor: c.cardTotalBg }]}
            >
              <Ionicons
                name={copiedWhich === entry.id ? 'checkmark-circle' : 'copy-outline'}
                size={14}
                color={primaryInk}
              />
              <Text style={[styles.copyBtnText, { color: primaryInk }]}>
                {copiedWhich === entry.id ? 'Copied' : 'Copy URL'}
              </Text>
            </PressScale>
          </View>
        ))}
      </View>
    </View>
  );
}
