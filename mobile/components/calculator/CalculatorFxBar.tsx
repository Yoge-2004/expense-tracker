/**
 * @file CalculatorFxBar.tsx
 * @description Collapsible bidirectional FX conversion bar and quick-convert currency chips
 * for `FloatingCalculator`.
 */

import React from 'react';
import { ScrollView, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText as Text } from '../primitives/ThemedText';
import { PressScale } from '../ui';
import { ensureColorContrast, ThemeColors } from '../../constants/theme';
import { MAJOR_CURRENCIES } from './calculatorEngine';
import { floatingCalculatorStyles as styles } from './floatingCalculatorStyles';

export interface CalculatorFxBarProps {
  colors: ThemeColors;
  currency: string;
  currSymbol: string;
  fxFrom: string;
  fxTo: string;
  isConverting: boolean;
  onCycleFrom: () => void;
  onCycleTo: () => void;
  onSwap: () => void;
  onConvert: (from: string, to: string) => void;
  onQuickConvert: (from: string, to: string) => void;
}

/** Bidirectional FX currency converter bar with one-tap quick pair chips. */
export const CalculatorFxBar: React.FC<CalculatorFxBarProps> = ({
  colors: c,
  currency,
  currSymbol,
  fxFrom,
  fxTo,
  isConverting,
  onCycleFrom,
  onCycleTo,
  onSwap,
  onConvert,
  onQuickConvert,
}) => {
  const baseCurrency = currency || 'INR';
  const accentOnCard = ensureColorContrast(c.primary, c.card, 4.5);

  const quickPairs = [
    { from: 'USD', to: baseCurrency, label: `USD → ${currSymbol}` },
    { from: 'EUR', to: baseCurrency, label: `EUR → ${currSymbol}` },
    { from: 'GBP', to: baseCurrency, label: `GBP → ${currSymbol}` },
    { from: 'AED', to: baseCurrency, label: `AED → ${currSymbol}` },
    { from: baseCurrency, to: 'USD', label: `${currSymbol} → USD` },
    { from: 'SGD', to: baseCurrency, label: `SGD → ${currSymbol}` },
    { from: 'JPY', to: baseCurrency, label: `JPY → ${currSymbol}` },
  ];

  return (
    <View style={[styles.fxPanel, { backgroundColor: c.inputBg }]}>
      <View style={styles.fxRow}>
        <PressScale
          onPress={onCycleFrom}
          haptic="selection"
          style={[styles.fxSelect, { backgroundColor: c.card }]}
          accessibilityLabel="Change source currency"
        >
          <Text numeric style={[styles.fxSelectText, { color: c.text }]}>{fxFrom}</Text>
        </PressScale>

        <PressScale
          onPress={onSwap}
          haptic="light"
          scaleTo={0.88}
          style={[styles.fxSwap, { backgroundColor: c.card }]}
          accessibilityLabel="Swap currencies"
        >
          <Ionicons name="swap-horizontal" size={15} color={accentOnCard} />
        </PressScale>

        <PressScale
          onPress={onCycleTo}
          haptic="selection"
          style={[styles.fxSelect, { backgroundColor: c.card }]}
          accessibilityLabel="Change target currency"
        >
          <Text numeric style={[styles.fxSelectText, { color: c.text }]}>{fxTo}</Text>
        </PressScale>

        <PressScale
          disabled={isConverting}
          onPress={() => onConvert(fxFrom, fxTo)}
          haptic="medium"
          style={[styles.fxConvertBtn, { backgroundColor: c.primary, opacity: isConverting ? 0.6 : 1 }]}
          accessibilityLabel="Convert value"
        >
          <Text style={[styles.fxConvertText, { color: c.onPrimary }]}>
            {isConverting ? '...' : 'Convert'}
          </Text>
        </PressScale>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.fxQuickScroll}>
        {quickPairs.map((item) => (
          <PressScale
            key={item.label}
            disabled={isConverting}
            onPress={() => onQuickConvert(item.from, item.to)}
            haptic="selection"
            style={[styles.fxQuickChip, { backgroundColor: c.card, opacity: isConverting ? 0.6 : 1 }]}
          >
            <Text numeric style={[styles.fxQuickText, { color: accentOnCard }]}>
              {item.label}
            </Text>
          </PressScale>
        ))}
      </ScrollView>
    </View>
  );
};

export function nextMajorCurrency(current: string): string {
  const idx = MAJOR_CURRENCIES.indexOf(current as (typeof MAJOR_CURRENCIES)[number]);
  return MAJOR_CURRENCIES[(idx + 1) % MAJOR_CURRENCIES.length];
}
