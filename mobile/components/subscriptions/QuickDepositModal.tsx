/**
 * @file QuickDepositModal.tsx
 * @description Standardized bottom sheet for quickly depositing an installment
 * towards a Chit Fund, Recurring Deposit, or Savings Goal.
 */

import React, { memo, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ThemedText as Text } from '../primitives/ThemedText';
import { AnimatedSheetModal, AppButton, AppInput, ModalHeader } from '../ui';
import { ThemeColors, ensureColorContrast, radius } from '../../constants/theme';
import { RecurringSavingsGoal } from './subscriptionsTypes';

export interface QuickDepositModalProps {
  goal: RecurringSavingsGoal | null;
  onClose: () => void;
  onDeposit: (goal: RecurringSavingsGoal, amount: number) => Promise<void>;
  currSym: string;
  colors: ThemeColors;
}

export const QuickDepositModal = memo(function QuickDepositModal({
  goal,
  onClose,
  onDeposit,
  currSym,
  colors: c,
}: QuickDepositModalProps) {
  const insets = useSafeAreaInsets();
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (goal) {
      setAmount(String(goal.recurringAmount || ''));
      setBusy(false);
      setErrorMsg(null);
    }
  }, [goal]);

  if (!goal) return null;

  const handleSave = async () => {
    const num = Number.parseFloat(amount);
    if (Number.isNaN(num) || num <= 0) {
      setErrorMsg('Please enter an amount greater than 0.');
      return;
    }
    setErrorMsg(null);
    setBusy(true);
    try {
      await onDeposit(goal, num);
    } catch (err) {
      setErrorMsg(err instanceof Error && err.message ? err.message : 'Failed to record deposit.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AnimatedSheetModal
      visible={!!goal}
      onClose={busy ? () => {} : onClose}
      handleColor={c.borderAccent}
      sheetStyle={[
        styles.sheet,
        {
          backgroundColor: c.card,
          paddingBottom: Math.max(20, insets.bottom + 14),
        },
      ]}
    >
      <ModalHeader
        colors={c}
        title="Record deposit"
        subtitle={`Adding to ${goal.name}`}
        icon="wallet-outline"
        onClose={busy ? () => {} : onClose}
        closeLabel="Close deposit sheet"
      />

      <View style={[styles.hintStrip, { backgroundColor: c.cardTotalBg }]}>
        <Text style={[styles.hintText, { color: c.textMuted }]}>Target installment</Text>
        <Text style={[styles.hintValue, { color: ensureColorContrast(c.warning, c.cardTotalBg, 4.5) }]} numeric>
          {currSym}{Number(goal.recurringAmount || 0).toLocaleString()}
        </Text>
      </View>

      <AppInput
        colors={c}
        label={`Deposit amount (${currSym})`}
        icon="cash-outline"
        numeric
        accentColor={c.warning}
        keyboardType="decimal-pad"
        placeholder="0.00"
        value={amount}
        error={errorMsg || undefined}
        onChangeText={(val) => {
          setAmount(val);
          if (errorMsg) setErrorMsg(null);
        }}
        autoFocus
      />

      <View style={styles.actions}>
        <AppButton
          colors={c}
          label="Cancel"
          variant="ghost"
          size="md"
          disabled={busy}
          onPress={onClose}
          style={styles.cancelBtn}
        />
        <AppButton
          colors={c}
          label="Save deposit"
          icon="checkmark-outline"
          bgColor={c.warning}
          fgColor={c.onWarning}
          size="md"
          loading={busy}
          onPress={() => void handleSave()}
          style={styles.saveBtn}
        />
      </View>
    </AnimatedSheetModal>
  );
});

QuickDepositModal.displayName = 'QuickDepositModal';

const styles = StyleSheet.create({
  sheet: {
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    paddingHorizontal: 20,
    paddingTop: 6,
    gap: 14,
  },
  hintStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderRadius: radius.md,
  },
  hintText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  hintValue: {
    fontSize: 14,
    fontWeight: '700',
  },
  actions: {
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
