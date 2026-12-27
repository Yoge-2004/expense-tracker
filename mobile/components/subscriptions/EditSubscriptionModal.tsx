/**
 * @file EditSubscriptionModal.tsx
 * @description Standardized bottom sheet for editing recurring subscriptions using
 * AnimatedSheetModal, ModalHeader, AppInput, AppButton, and PressScale chips.
 */

import React, { useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { ThemedText as Text } from '../primitives/ThemedText';
import { AnimatedSheetModal, AppButton, AppInput, ModalHeader } from '../ui';
import { useAuth } from '../../context/auth/AuthContext';
import { useAlert } from '../../context/alert/AlertContext';
import { Colors, ensureColorContrast } from '../../constants/theme';
import { apiRequest } from '../../services/api';
import { getCurrencySymbol } from '../../services/currency';
import { ThemedScrollView } from '../primitives/ThemedScrollbar';
import { EditSubscriptionSelectors } from './EditSubscriptionSelectors';
import { editSubscriptionModalStyles as styles } from './editSubscriptionModalStyles';

interface Category {
  id: number;
  name: string;
}

interface SubscriptionUpdatePayload {
  description: string;
  amount: number;
  categoryId: number;
  frequency: string;
  nextDueDate?: string;
  intervalDays?: number;
}

interface Subscription {
  id: number;
  description: string;
  amount: number;
  categoryId: number;
  categoryName?: string;
  frequency: string;
  intervalDays?: number;
  nextDueDate?: string;
}

interface EditSubscriptionModalProps {
  visible: boolean;
  subscription: Subscription | null;
  categories: Category[];
  onClose: () => void;
  onUpdated: () => void;
}

export const EditSubscriptionModal: React.FC<EditSubscriptionModalProps> = ({
  visible,
  subscription,
  categories,
  onClose,
  onUpdated,
}) => {
  const { userId, theme, currency, themeColors } = useAuth();
  const { showAlert } = useAlert();
  const c = themeColors || Colors[theme];
  const currSym = getCurrencySymbol(currency);
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();

  const [desc, setDesc] = useState('');
  const [amount, setAmount] = useState('');
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [frequency, setFrequency] = useState('MONTHLY');
  const [intervalDays, setIntervalDays] = useState('30');
  const [nextDueDate, setNextDueDate] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [prevSub, setPrevSub] = useState(subscription);
  if (prevSub !== subscription) {
    setPrevSub(subscription);
    setFormError(null);
    if (subscription) {
      setDesc(subscription.description || '');
      setAmount(String(subscription.amount || ''));
      setCategoryId(subscription.categoryId || (categories[0]?.id ?? null));
      setFrequency(subscription.frequency || 'MONTHLY');
      setIntervalDays(String(subscription.intervalDays || '30'));
      setNextDueDate(subscription.nextDueDate ? subscription.nextDueDate.split('T')[0] : '');
    }
  }

  const clearError = () => {
    if (formError) setFormError(null);
  };

  const handleSave = async () => {
    if (!subscription || !userId) return;
    if (!desc.trim()) {
      setFormError('Please enter a description for the subscription.');
      return;
    }
    const numAmt = Number.parseFloat(amount);
    if (Number.isNaN(numAmt) || numAmt <= 0) {
      setFormError('Please enter a valid positive amount.');
      return;
    }
    if (!categoryId) {
      setFormError('Please select a category.');
      return;
    }

    const payload: SubscriptionUpdatePayload = {
      description: desc.trim(),
      amount: numAmt,
      categoryId,
      frequency,
      nextDueDate: nextDueDate || undefined,
    };

    if (frequency === 'CUSTOM') {
      const days = Number.parseInt(intervalDays, 10);
      if (Number.isNaN(days) || days < 1) {
        setFormError('Custom interval must be at least 1 day.');
        return;
      }
      payload.intervalDays = days;
    }

    setFormError(null);
    setSaving(true);
    try {
      await apiRequest(`/expenses/recurring/${subscription.id}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      onUpdated();
      onClose();
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Could not update subscription.';
      setFormError(msg);
      showAlert('Update Failed', msg);
    } finally {
      setSaving(false);
    }
  };

  if (!subscription) return null;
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
          maxHeight: Math.round(windowHeight * 0.88),
          paddingBottom: Math.max(18, insets.bottom + 12),
        },
      ]}
    >
      <ModalHeader
        colors={c}
        title="Edit subscription"
        subtitle="Update amount, cycle, or next due date"
        icon="repeat-outline"
        onClose={onClose}
      />

      <ThemedScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
        <AppInput
          colors={c}
          label="Service or description"
          icon="document-text-outline"
          value={desc}
          onChangeText={(text) => { setDesc(text); clearError(); }}
          placeholder="e.g. Netflix, Spotify, Figma"
        />

        <AppInput
          colors={c}
          label={`Billing amount (${currSym})`}
          icon="cash-outline"
          numeric
          value={amount}
          onChangeText={(text) => { setAmount(text); clearError(); }}
          keyboardType="decimal-pad"
          placeholder="0.00"
        />

        <EditSubscriptionSelectors
          colors={c}
          categories={categories}
          categoryId={categoryId}
          frequency={frequency}
          onSelectCategory={(id) => { setCategoryId(id); clearError(); }}
          onSelectFrequency={(freq) => { setFrequency(freq); clearError(); }}
        />

        {frequency === 'CUSTOM' && (
          <AppInput
            colors={c}
            label="Repeat every (days)"
            icon="time-outline"
            numeric
            value={intervalDays}
            onChangeText={(text) => { setIntervalDays(text); clearError(); }}
            keyboardType="number-pad"
            placeholder="45"
          />
        )}

        <AppInput
          colors={c}
          label="Next due date (YYYY-MM-DD)"
          icon="calendar-outline"
          numeric
          value={nextDueDate}
          onChangeText={(text) => { setNextDueDate(text); clearError(); }}
          placeholder="2026-03-31"
        />

        {!!formError && (
          <View style={[styles.errorBanner, { backgroundColor: c.cardCountBg }]}>
            <Ionicons name="alert-circle" size={16} color={dangerInk} />
            <Text style={[styles.errorBannerText, { color: dangerInk }]}>{formError}</Text>
          </View>
        )}

        <AppButton
          colors={c}
          label="Save changes"
          icon="checkmark-outline"
          variant="primary"
          size="lg"
          loading={saving}
          onPress={() => void handleSave()}
        />
      </ThemedScrollView>
    </AnimatedSheetModal>
  );
};
