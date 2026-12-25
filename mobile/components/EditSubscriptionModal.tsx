/**
 * @file EditSubscriptionModal.tsx
 * @description Standardized bottom sheet for editing recurring subscriptions using
 * AnimatedSheetModal, ModalHeader, AppInput, AppButton, and PressScale chips.
 */

import React, { useState } from 'react';
import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { ThemedText as Text } from './ThemedText';
import { AnimatedSheetModal, AppButton, AppInput, ModalHeader, PressScale } from './ui';
import { useAuth } from '../context/AuthContext';
import { useAlert } from '../context/AlertContext';
import { Colors, ensureColorContrast, getCategoryIconName, radius } from '../constants/theme';
import { apiRequest } from '../services/api';
import { getCurrencySymbol } from '../services/currency';
import { ThemedScrollView } from './ThemedScrollbar';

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
          onChangeText={(text) => {
            setDesc(text);
            if (formError) setFormError(null);
          }}
          placeholder="e.g. Netflix, Spotify, Figma"
        />

        <AppInput
          colors={c}
          label={`Billing amount (${currSym})`}
          icon="cash-outline"
          numeric
          value={amount}
          onChangeText={(text) => {
            setAmount(text);
            if (formError) setFormError(null);
          }}
          keyboardType="decimal-pad"
          placeholder="0.00"
        />

        {/* Category selection */}
        <View style={styles.field}>
          <Text style={[styles.label, { color: c.textMuted }]}>Category</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.catChips}>
            {categories.map((cat) => {
              const isSelected = categoryId === cat.id;
              return (
                <PressScale
                  key={cat.id}
                  haptic="selection"
                  scaleTo={0.94}
                  onPress={() => {
                    setCategoryId(cat.id);
                    if (formError) setFormError(null);
                  }}
                  style={[
                    styles.catChip,
                    { backgroundColor: isSelected ? c.primary : c.inputBg },
                  ]}
                  accessibilityState={{ selected: isSelected }}
                >
                  <Ionicons
                    name={getCategoryIconName(cat.name)}
                    size={14}
                    color={isSelected ? c.onPrimary : c.primary}
                  />
                  <Text
                    style={[
                      styles.catChipText,
                      {
                        color: isSelected ? c.onPrimary : c.text,
                        fontWeight: isSelected ? '700' : '600',
                      },
                    ]}
                  >
                    {cat.name}
                  </Text>
                </PressScale>
              );
            })}
          </ScrollView>
        </View>

        {/* Frequency Selection */}
        <View style={styles.field}>
          <Text style={[styles.label, { color: c.textMuted }]}>Billing frequency</Text>
          <View style={styles.freqRow}>
            {['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY', 'CUSTOM'].map((f) => {
              const isSelected = frequency === f;
              return (
                <PressScale
                  key={f}
                  haptic="selection"
                  scaleTo={0.94}
                  onPress={() => {
                    setFrequency(f);
                    if (formError) setFormError(null);
                  }}
                  style={[
                    styles.freqBtn,
                    { backgroundColor: isSelected ? c.primary : c.inputBg },
                  ]}
                  accessibilityState={{ selected: isSelected }}
                >
                  <Text
                    style={[
                      styles.freqBtnText,
                      {
                        color: isSelected ? c.onPrimary : c.textMuted,
                        fontWeight: isSelected ? '700' : '600',
                      },
                    ]}
                  >
                    {f.charAt(0) + f.slice(1).toLowerCase()}
                  </Text>
                </PressScale>
              );
            })}
          </View>
        </View>

        {frequency === 'CUSTOM' && (
          <AppInput
            colors={c}
            label="Repeat every (days)"
            icon="time-outline"
            numeric
            value={intervalDays}
            onChangeText={(text) => {
              setIntervalDays(text);
              if (formError) setFormError(null);
            }}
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
          onChangeText={(text) => {
            setNextDueDate(text);
            if (formError) setFormError(null);
          }}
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

const styles = StyleSheet.create({
  sheet: {
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    paddingHorizontal: 20,
    paddingTop: 6,
  },
  scrollContent: {
    gap: 14,
    paddingBottom: 12,
  },
  field: {
    gap: 8,
  },
  label: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  catChips: {
    gap: 8,
    paddingVertical: 2,
  },
  catChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    height: 38,
    borderRadius: radius.pill,
  },
  catChipText: {
    fontSize: 12.5,
  },
  freqRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  freqBtn: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: radius.pill,
  },
  freqBtnText: {
    fontSize: 12.5,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: radius.md,
  },
  errorBannerText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '600',
    lineHeight: 17,
  },
});
