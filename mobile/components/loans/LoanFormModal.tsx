/**
 * @file LoanFormModal.tsx
 * @description Standardized Add / Edit bottom sheet for peer loans & adjustments
 * using AnimatedSheetModal, ModalHeader, AppInput, AppButton, LuxurySwitch, and PressScale.
 */

import React from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ThemedText as Text } from '../ThemedText';
import { ThemedScrollView } from '../ThemedScrollbar';
import {
  AnimatedSheetModal,
  AppButton,
  AppInput,
  LuxurySwitch,
  ModalHeader,
  PressScale,
} from '../ui';
import { ThemeColors, ensureColorContrast, radius } from '../../constants/theme';
import { LoanAdjustment, LoanType } from '../../types/domain';
import { LoanExpenseCandidate, ReminderFrequency } from './loansTypes';

interface LoanFormModalProps {
  visible: boolean;
  editingLoan: LoanAdjustment | null;
  formType: LoanType;
  formCounterparty: string;
  formAmount: string;
  formDueDate: string;
  formNotes: string;
  formExpenseId: number | null;
  formReminderEnabled: boolean;
  formReminderDate: string;
  formReminderTime: string;
  formReminderFrequency: ReminderFrequency;
  selectedExpenseObj: LoanExpenseCandidate | null;
  hasExpenses: boolean;
  isSubmitting: boolean;
  formError?: string | null;
  currSymbol: string;
  colors: ThemeColors;
  onClose: () => void;
  onSave: () => void;
  onSetFormType: (type: LoanType) => void;
  onSetFormCounterparty: (text: string) => void;
  onSetFormAmount: (text: string) => void;
  onSetFormDueDate: (text: string) => void;
  onSetFormNotes: (text: string) => void;
  onClearLinkedExpense: () => void;
  onOpenExpensePicker: () => void;
  onToggleReminderEnabled: () => void;
  onSetReminderFrequency: (freq: ReminderFrequency) => void;
  onSetReminderTime: (time: string) => void;
  onSetReminderDate: (date: string) => void;
}

export const LoanFormModal: React.FC<LoanFormModalProps> = React.memo(({
  visible,
  editingLoan,
  formType,
  formCounterparty,
  formAmount,
  formDueDate,
  formNotes,
  formExpenseId,
  formReminderEnabled,
  formReminderDate,
  formReminderTime,
  formReminderFrequency,
  selectedExpenseObj,
  hasExpenses,
  isSubmitting,
  formError,
  currSymbol,
  colors: c,
  onClose,
  onSave,
  onSetFormType,
  onSetFormCounterparty,
  onSetFormAmount,
  onSetFormDueDate,
  onSetFormNotes,
  onClearLinkedExpense,
  onOpenExpensePicker,
  onToggleReminderEnabled,
  onSetReminderFrequency,
  onSetReminderTime,
  onSetReminderDate,
}) => {
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const primaryInk = ensureColorContrast(c.primary, c.card, 4.5);
  const dangerInk = ensureColorContrast(c.danger, c.cardCountBg, 4.5);

  return (
    <AnimatedSheetModal
      visible={visible}
      onClose={onClose}
      handleColor={c.borderAccent}
      sheetStyle={[
        styles.sheet,
        {
          backgroundColor: c.card,
          maxHeight: Math.round(windowHeight * 0.90),
          paddingBottom: Math.max(18, insets.bottom + 12),
        },
      ]}
    >
      <ModalHeader
        colors={c}
        title={editingLoan ? 'Edit loan' : 'New peer loan'}
        subtitle="Track casual splits, lent money, or borrowings"
        icon="swap-horizontal-outline"
        onClose={onClose}
      />

      <ThemedScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
        {/* Type Switcher */}
        <View style={[styles.typeToggleWrap, { backgroundColor: c.inputBg }]}>
          <PressScale
            haptic="selection"
            scaleTo={0.96}
            onPress={() => onSetFormType('LENT')}
            accessibilityLabel="Set type to Lent (They Owe Me)"
            accessibilityState={{ selected: formType === 'LENT' }}
            style={[
              styles.typeOption,
              formType === 'LENT' && { backgroundColor: c.success },
            ]}
          >
            <Ionicons
              name="arrow-down-circle"
              size={16}
              color={formType === 'LENT' ? c.onSuccess : c.textMuted}
            />
            <Text
              numberOfLines={1}
              style={[
                styles.typeText,
                { color: formType === 'LENT' ? c.onSuccess : c.text },
              ]}
            >
              Lent to them
            </Text>
          </PressScale>

          <PressScale
            haptic="selection"
            scaleTo={0.96}
            onPress={() => onSetFormType('BORROWED')}
            accessibilityLabel="Set type to Borrowed (I Owe)"
            accessibilityState={{ selected: formType === 'BORROWED' }}
            style={[
              styles.typeOption,
              formType === 'BORROWED' && { backgroundColor: c.danger },
            ]}
          >
            <Ionicons
              name="arrow-up-circle"
              size={16}
              color={formType === 'BORROWED' ? c.onDanger : c.textMuted}
            />
            <Text
              numberOfLines={1}
              style={[
                styles.typeText,
                { color: formType === 'BORROWED' ? c.onDanger : c.text },
              ]}
            >
              I borrowed
            </Text>
          </PressScale>
        </View>

        {/* Link Previous Expense */}
        <View style={styles.field}>
          <View style={styles.sectionLabelRow}>
            <Text style={[styles.label, { color: c.textMuted }]}>
              Linked expense (optional)
            </Text>
            {formExpenseId ? (
              <PressScale
                onPress={onClearLinkedExpense}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                accessibilityLabel="Clear linked expense"
              >
                <Text style={{ fontSize: 12, color: c.accent, fontWeight: '700' }}>Clear</Text>
              </PressScale>
            ) : null}
          </View>

          {formExpenseId && selectedExpenseObj ? (
            <View style={[styles.selectedExpCard, { backgroundColor: c.cardTotalBg }]}>
              <Ionicons name="link" size={16} color={primaryInk} />
              <View style={styles.flexOne}>
                <Text style={[styles.selectedExpTitle, { color: c.text }]} numberOfLines={1}>
                  {selectedExpenseObj.description || 'Expense'}
                </Text>
                <Text style={[styles.selectedExpSub, { color: c.textMuted }]} numeric>
                  {currSymbol}{Number(selectedExpenseObj.amount).toLocaleString()} · {selectedExpenseObj.expenseDate}
                </Text>
              </View>
              <PressScale onPress={onOpenExpensePicker} accessibilityLabel="Change linked expense">
                <Text style={{ color: primaryInk, fontSize: 12.5, fontWeight: '700' }}>Change</Text>
              </PressScale>
            </View>
          ) : (
            <PressScale
              haptic="light"
              scaleTo={0.98}
              onPress={onOpenExpensePicker}
              accessibilityLabel="Choose from recent expenses"
              style={[styles.linkExpenseBtn, { backgroundColor: c.inputBg }]}
            >
              <Ionicons name="link-outline" size={16} color={primaryInk} />
              <Text style={[styles.linkExpenseText, { color: c.text }]}>
                {hasExpenses ? 'Pick from recent expenses…' : 'No past expenses recorded yet'}
              </Text>
              <Ionicons name="chevron-forward" size={15} color={c.textMuted} />
            </PressScale>
          )}
        </View>

        <AppInput
          colors={c}
          label="Person or counterparty *"
          icon="person-outline"
          placeholder="e.g. Alex, Rahul, Dinner split"
          value={formCounterparty}
          onChangeText={onSetFormCounterparty}
        />

        <AppInput
          colors={c}
          label={`Amount (${currSymbol}) *`}
          icon="cash-outline"
          numeric
          placeholder="0.00"
          keyboardType="decimal-pad"
          value={formAmount}
          onChangeText={onSetFormAmount}
        />

        <AppInput
          colors={c}
          label="Expected due date (optional)"
          icon="calendar-outline"
          numeric
          placeholder="YYYY-MM-DD"
          value={formDueDate}
          onChangeText={onSetFormDueDate}
        />

        <AppInput
          colors={c}
          label="Notes (optional)"
          icon="document-text-outline"
          placeholder="e.g. Goa trip cab fare split"
          multiline
          numberOfLines={2}
          value={formNotes}
          onChangeText={onSetFormNotes}
        />

        {/* Reminder Card */}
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
                {(['ONCE', 'DAILY', 'WEEKLY', 'MONTHLY'] as const).map((freq) => {
                  const active = formReminderFrequency === freq;
                  return (
                    <PressScale
                      key={freq}
                      haptic="selection"
                      scaleTo={0.94}
                      onPress={() => onSetReminderFrequency(freq)}
                      accessibilityLabel={`Reminder frequency ${freq}`}
                      accessibilityState={{ selected: active }}
                      style={[
                        styles.chip,
                        { backgroundColor: active ? c.primary : c.card },
                      ]}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          { color: active ? c.onPrimary : c.text },
                        ]}
                      >
                        {freq.charAt(0) + freq.slice(1).toLowerCase()}
                      </Text>
                    </PressScale>
                  );
                })}
              </View>

              <Text style={[styles.label, { color: c.textMuted }]}>Time</Text>
              <View style={styles.chipsRow}>
                {(['09:00', '12:00', '18:00', '20:30'] as const).map((t) => {
                  const active = formReminderTime === t;
                  return (
                    <PressScale
                      key={t}
                      haptic="selection"
                      scaleTo={0.94}
                      onPress={() => onSetReminderTime(t)}
                      accessibilityLabel={`Reminder time ${t}`}
                      accessibilityState={{ selected: active }}
                      style={[
                        styles.chip,
                        { backgroundColor: active ? c.primary : c.card },
                      ]}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          { color: active ? c.onPrimary : c.text },
                        ]}
                        numeric
                      >
                        {t === '09:00' ? '9 AM' : t === '12:00' ? '12 PM' : t === '18:00' ? '6 PM' : '8:30 PM'}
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

        {!!formError && (
          <View style={[styles.errorBanner, { backgroundColor: c.cardCountBg }]}>
            <Ionicons name="alert-circle" size={16} color={dangerInk} />
            <Text style={[styles.errorText, { color: dangerInk }]}>{formError}</Text>
          </View>
        )}

        <View style={styles.footer}>
          <AppButton
            colors={c}
            label="Cancel"
            variant="ghost"
            size="md"
            onPress={onClose}
            style={styles.cancelBtn}
          />
          <AppButton
            colors={c}
            label={editingLoan ? 'Update record' : 'Save loan'}
            icon="checkmark-outline"
            variant="primary"
            size="md"
            loading={isSubmitting}
            onPress={onSave}
            style={styles.saveBtn}
          />
        </View>
      </ThemedScrollView>
    </AnimatedSheetModal>
  );
});

LoanFormModal.displayName = 'LoanFormModal';

const styles = StyleSheet.create({
  sheet: {
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    paddingHorizontal: 20,
    paddingTop: 6,
  },
  scrollContent: {
    gap: 14,
    paddingBottom: 14,
  },
  flexOne: {
    flex: 1,
    minWidth: 0,
  },
  typeToggleWrap: {
    flexDirection: 'row',
    borderRadius: radius.pill,
    padding: 4,
    gap: 4,
  },
  typeOption: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    borderRadius: radius.pill,
  },
  typeText: {
    fontSize: 13,
    fontWeight: '700',
  },
  field: {
    gap: 6,
  },
  sectionLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  label: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  selectedExpCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: radius.md,
  },
  selectedExpTitle: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  selectedExpSub: {
    fontSize: 12,
  },
  linkExpenseBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 13,
    borderRadius: radius.md,
  },
  linkExpenseText: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '500',
  },
  reminderCard: {
    borderRadius: radius.lg,
    padding: 14,
    gap: 12,
  },
  reminderHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  reminderTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  reminderTitle: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  reminderSub: {
    fontSize: 11.5,
  },
  reminderControls: {
    gap: 8,
  },
  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.pill,
  },
  chipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: radius.md,
  },
  errorText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '600',
  },
  footer: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  cancelBtn: {
    flex: 1,
  },
  saveBtn: {
    flex: 1.6,
  },
});
