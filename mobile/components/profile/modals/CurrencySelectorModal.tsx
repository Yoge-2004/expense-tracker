/**
 * @file CurrencySelectorModal.tsx
 * @description Accessible search and selection bottom sheet for 65+ world currencies.
 */

import React, { memo, useState } from 'react';
import { View, StyleSheet, TouchableOpacity, FlatList } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { ThemedText as Text } from '../../primitives/ThemedText';
import { ThemeColors, ensureColorContrast } from '../../../constants/theme';
import { WORLD_CURRENCIES, CurrencyItem } from '../../../services/currency';
import { AnimatedSheetModal, AppInput, ModalHeader } from '../../ui';

export interface CurrencySelectorModalProps {
  visible: boolean;
  currency: string;
  colors: ThemeColors;
  onClose: () => void;
  onSelectCurrency: (code: string) => Promise<void>;
}

export const CurrencySelectorModal = memo(function CurrencySelectorModal({
  visible,
  currency,
  colors: c,
  onClose,
  onSelectCurrency,
}: CurrencySelectorModalProps) {
  const [currencySearch, setCurrencySearch] = useState('');

  const filteredCurrencies = WORLD_CURRENCIES.filter(
    (item: CurrencyItem) =>
      item.code.toLowerCase().includes(currencySearch.toLowerCase()) ||
      item.name.toLowerCase().includes(currencySearch.toLowerCase()) ||
      item.symbol.includes(currencySearch)
  );

  const handleSelect = async (code: string) => {
    Haptics.selectionAsync().catch(() => {});
    await onSelectCurrency(code);
  };

  const primaryInk = ensureColorContrast(c.primary, c.cardTotalBg, 4.5);

  return (
    <AnimatedSheetModal
      visible={visible}
      onClose={onClose}
      handleColor={c.textMuted + '40'}
      sheetStyle={[styles.sheet, { backgroundColor: c.surface }]}
    >
      <View style={styles.headerWrap}>
        <ModalHeader
          colors={c}
          title="Select currency"
          subtitle={`${WORLD_CURRENCIES.length} world currencies supported`}
          icon="cash-outline"
          onClose={onClose}
          closeLabel="Close currency picker"
        />
      </View>

      <AppInput
        colors={c}
        icon="search-outline"
        placeholder="Search by code, symbol, or country..."
        value={currencySearch}
        onChangeText={setCurrencySearch}
        containerStyle={styles.searchWrap}
        trailing={
          currencySearch.length > 0 ? (
            <TouchableOpacity
              onPress={() => setCurrencySearch('')}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              accessibilityLabel="Clear search"
              accessibilityRole="button"
            >
              <Ionicons name="close-circle" size={18} color={c.textMuted} />
            </TouchableOpacity>
          ) : undefined
        }
      />

      <FlatList
        keyboardShouldPersistTaps="handled"
        data={filteredCurrencies}
        keyExtractor={(item) => item.code}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.listContent}
        renderItem={({ item }) => {
          const isSelected = item.code === currency;
          return (
            <TouchableOpacity
              activeOpacity={0.75}
              style={[
                styles.currItemRow,
                isSelected && { backgroundColor: c.cardTotalBg },
              ]}
              onPress={() => void handleSelect(item.code)}
            >
              <View style={styles.currItemLeft}>
                <Text style={styles.currFlag}>{item.flag}</Text>
                <View>
                  <Text style={[styles.currCodeText, { color: c.text }]}>{item.code}</Text>
                  <Text style={[styles.currNameText, { color: c.textMuted }]}>
                    {item.name}
                  </Text>
                </View>
              </View>
              <View style={styles.currItemRight}>
                <Text
                  numeric
                  style={[
                    styles.currSymbolText,
                    { color: isSelected ? primaryInk : c.textMuted },
                  ]}
                >
                  {item.symbol}
                </Text>
                {isSelected && (
                  <Ionicons name="checkmark-circle" size={20} color={primaryInk} />
                )}
              </View>
            </TouchableOpacity>
          );
        }}
      />
    </AnimatedSheetModal>
  );
});

const styles = StyleSheet.create({
  sheet: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    maxHeight: '82%',
    paddingBottom: 20,
    maxWidth: 560,
  },
  headerWrap: {
    paddingHorizontal: 20,
    paddingTop: 10,
  },
  searchWrap: {
    paddingHorizontal: 20,
    marginBottom: 10,
  },
  listContent: {
    paddingHorizontal: 12,
    paddingBottom: 12,
  },
  currItemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 14,
  },
  currItemLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  currFlag: {
    fontSize: 22,
  },
  currCodeText: {
    fontSize: 15,
    fontWeight: '600',
  },
  currNameText: {
    fontSize: 12,
    marginTop: 1,
  },
  currItemRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  currSymbolText: {
    fontSize: 15,
    fontWeight: '700',
  },
});
