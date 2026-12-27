/**
 * @file RegisterCurrencyModal.tsx
 * @description Bottom-sheet currency picker modal for the account registration screen (SRP).
 */
import React from 'react';
import { FlatList, View } from 'react-native';
import { ThemedText as Text } from '../../primitives/ThemedText';
import { AnimatedSheetModal, ModalHeader, PressScale } from '../../ui';
import { WORLD_CURRENCIES } from '../../../services/currency';
import { ThemeColors } from '../../../constants/theme';
import { registerStyles as styles } from './registerStyles';

interface RegisterCurrencyModalProps {
  visible: boolean;
  currency: string;
  colors: ThemeColors;
  primaryInk: string;
  bottomInset: number;
  onSelect: (code: string) => void;
  onClose: () => void;
}

/** Animated bottom-sheet picker for choosing the account's default display currency. */
export function RegisterCurrencyModal({
  visible,
  currency,
  colors: c,
  primaryInk,
  bottomInset,
  onSelect,
  onClose,
}: RegisterCurrencyModalProps) {
  return (
    <AnimatedSheetModal
      visible={visible}
      onClose={onClose}
      handleColor={c.borderAccent}
      sheetStyle={[
        styles.currencySheet,
        { backgroundColor: c.card, paddingBottom: Math.max(20, bottomInset + 14) },
      ]}
    >
      <ModalHeader
        colors={c}
        title="Choose currency"
        subtitle="Pick your default display currency"
        icon="globe-outline"
        onClose={onClose}
      />
      <FlatList
        data={WORLD_CURRENCIES}
        keyExtractor={(item) => item.code}
        style={{ maxHeight: 400 }}
        contentContainerStyle={{ gap: 8, paddingBottom: 8 }}
        renderItem={({ item }) => {
          const isSelected = item.code === currency;
          return (
            <PressScale
              haptic="selection"
              scaleTo={0.98}
              onPress={() => {
                onSelect(item.code);
                onClose();
              }}
              style={[
                styles.currencyModalItem,
                { backgroundColor: isSelected ? c.cardTotalBg : c.inputBg },
              ]}
            >
              <View style={styles.modalItemLeft}>
                <Text style={styles.modalItemFlag}>{item.flag}</Text>
                <View>
                  <Text style={[styles.modalItemName, { color: c.text }]}>{item.name}</Text>
                  <Text style={[styles.modalItemCode, { color: c.textMuted }]}>{item.code}</Text>
                </View>
              </View>
              <Text style={[styles.modalItemSymbol, { color: isSelected ? primaryInk : c.text }]}>
                {item.symbol}
              </Text>
            </PressScale>
          );
        }}
      />
    </AnimatedSheetModal>
  );
}
