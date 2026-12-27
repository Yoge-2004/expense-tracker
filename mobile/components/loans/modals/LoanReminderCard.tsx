/**
 * @file LoanReminderCard.tsx
 * @description Push reminder configuration card (frequency, preset/custom time,
 * and one-time reminder date) for LoanFormModal.
 */

import React from 'react';
import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText as Text } from '../../primitives/ThemedText';
import { AppInput, LuxurySwitch, PressScale } from '../../ui';
import { ThemeColors } from '../../../constants/theme';
import { LoanType } from '../../../types/domain';
import { ReminderFrequency } from '../loansTypes';
import { loanFormStyles as styles } from './loanFormStyles';

const REMINDER_FREQUENCIES: readonly ReminderFrequency[] = ['ONCE', 'DAILY', 'WEEKLY', 'MONTHLY'];
const REMINDER_TIME_PRESETS: readonly { value: string; label: string }[] = [
  { value: '09:00', label: '9 AM' },
  { value: '12:00', label: '12 PM' },
  { value: '18:00', label: '6 PM' },
  { value: '20:30', label: '8:30 PM' },
];

interface LoanReminderCardProps {
  colors: ThemeColors;
  primaryInk: string;
  formType: LoanType;
  formReminderEnabled: boolean;
  formReminderDate: string;
  formReminderTime: string;
  formReminderFrequency: ReminderFrequency;
  onToggleReminderEnabled: () => void;
  onSetReminderFrequency: (freq: ReminderFrequency) => void;
  onSetReminderTime: (time: string) => void;
  onSetReminderDate: (date: string) => void;
}

export const LoanReminderCard: React.FC<LoanReminderCardProps> = React.memo(({
  colors: c,
  primaryInk,
  formType,
  formReminderEnabled,
  formReminderDate,
  formReminderTime,
  formReminderFrequency,
  onToggleReminderEnabled,
  onSetReminderFrequency,
  onSetReminderTime,
  onSetReminderDate,
}) => (
  <View style={[styles.reminderCard, { backgroundColor: c.cardTotalBg }]}>
    <View style={styles.reminderHeader}>
      <View style={styles.reminderTitleWrap}>
        <Ionicons
          name={formReminderEnabled ? 'notifications' : 'notifications-outline'}
          size={18}
          color={formReminderEnabled ? primaryInk : c.textMuted}
        />
        <View style={styles.flexOne}>
          <Text style={[styles.reminderTitle, { color: c.text }]}>
            Reminder to {formType === 'LENT' ? 'collect' : 'repay'}
          </Text>
          <Text style={[styles.reminderSub, { color: c.textMuted }]}>
            On-device push alerts
          </Text>
        </View>
      </View>
      <LuxurySwitch
        value={formReminderEnabled}
        onValueChange={onToggleReminderEnabled}
        colors={c}
        accessibilityLabel="Toggle reminder notification"
      />
    </View>

    {formReminderEnabled && (
      <View style={styles.reminderControls}>
        <Text style={[styles.label, { color: c.textMuted }]}>Frequency</Text>
        <View style={styles.chipsRow}>
          {REMINDER_FREQUENCIES.map((freq) => {
            const active = formReminderFrequency === freq;
            return (
              <PressScale
                key={freq}
                haptic="selection"
                scaleTo={0.94}
                onPress={() => onSetReminderFrequency(freq)}
                accessibilityLabel={`Reminder frequency ${freq}`}
                accessibilityState={{ selected: active }}
                style={[styles.chip, { backgroundColor: active ? c.primary : c.card }]}
              >
                <Text style={[styles.chipText, { color: active ? c.onPrimary : c.text }]}>
                  {freq.charAt(0) + freq.slice(1).toLowerCase()}
                </Text>
              </PressScale>
            );
          })}
        </View>

        <Text style={[styles.label, { color: c.textMuted }]}>Time</Text>
        <View style={styles.chipsRow}>
          {REMINDER_TIME_PRESETS.map(({ value, label }) => {
            const active = formReminderTime === value;
            return (
              <PressScale
                key={value}
                haptic="selection"
                scaleTo={0.94}
                onPress={() => onSetReminderTime(value)}
                accessibilityLabel={`Reminder time ${value}`}
                accessibilityState={{ selected: active }}
                style={[styles.chip, { backgroundColor: active ? c.primary : c.card }]}
              >
                <Text style={[styles.chipText, { color: active ? c.onPrimary : c.text }]} numeric>
                  {label}
                </Text>
              </PressScale>
            );
          })}
        </View>

        <AppInput
          colors={c}
          label="Custom time (HH:mm)"
          icon="time-outline"
          numeric
          placeholder="09:00"
          value={formReminderTime}
          onChangeText={onSetReminderTime}
        />

        {formReminderFrequency === 'ONCE' && (
          <AppInput
            colors={c}
            label="Reminder date (YYYY-MM-DD)"
            icon="calendar-outline"
            numeric
            placeholder="YYYY-MM-DD"
            value={formReminderDate}
            onChangeText={onSetReminderDate}
          />
        )}
      </View>
    )}
  </View>
));

LoanReminderCard.displayName = 'LoanReminderCard';
