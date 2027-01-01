/**
 * @file FloatingCalculator.tsx
 * @description Tactile Editorial Luxury calculator sheet opened cleanly from the Dashboard header.
 * Powered by UI-thread Reanimated 4 springs, press-scale feedback, haptics, bill splitting,
 * bidirectional live FX conversion, responsive compact-height sizing, and 1-tap "Use amount".
 */

import React, { useCallback } from 'react';
import { ScrollView, View, useWindowDimensions } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSegments } from 'expo-router';
import { ThemedText as Text } from '../primitives/ThemedText';
import { useAuth } from '../../context/auth/AuthContext';
import { usePreferences } from '../../context/theme/PreferencesContext';
import { ensureColorContrast } from '../../constants/theme';
import { getCurrencySymbol } from '../../services/currency';
import { AnimatedSheetModal, ModalHeader, PressScale, UI_EASE_OUT } from '../ui';
import { floatingCalculatorStyles as styles } from './floatingCalculatorStyles';
import { CalculatorFxBar, nextMajorCurrency } from './CalculatorFxBar';
import { CalculatorKeypad } from './CalculatorKeypad';
import { useCalculatorController } from './useCalculatorController';

export const FloatingCalculator: React.FC = () => {
  const { token, currency } = useAuth();
  const { theme, themeColors: c } = usePreferences();
  const isLight = theme === 'light';
  const currSymbol = getCurrencySymbol(currency);
  const segments = useSegments();
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const compact = windowHeight < 740;
  const reduced = useReducedMotion();

  const readoutScale = useSharedValue(1);
  const readoutStyle = useAnimatedStyle(() => ({
    transform: [{ scale: readoutScale.get() }],
  }));

  const pulseReadout = useCallback(() => {
    if (reduced) return;
    readoutScale.set(
      withSequence(
        withTiming(1.045, { duration: 85, easing: UI_EASE_OUT }),
        withSpring(1, { duration: 220, dampingRatio: 0.72 })
      )
    );
  }, [reduced, readoutScale]);

  const calc = useCalculatorController(currency, pulseReadout);

  if (!token || ['login', 'register', 'forgot-password'].includes(segments[0] as string)) return null;

  const primaryInk = ensureColorContrast(c.primary, c.cardTotalBg, 4.5);
  const dangerInk = ensureColorContrast(c.danger, c.cardTotalBg, 4.5);

  return (
    <AnimatedSheetModal
      visible={calc.isOpen}
      onClose={() => calc.setIsOpen(false)}
      handleColor={c.textMuted + '40'}
      sheetStyle={[
        styles.sheet,
        {
          backgroundColor: c.surface,
          maxWidth: 440,
          paddingBottom: Math.max(insets.bottom + (compact ? 10 : 12), compact ? 14 : 22),
        },
      ]}
    >
      <ModalHeader
        colors={c}
        title="Calculator"
        icon="calculator-outline"
        onClose={() => calc.setIsOpen(false)}
        closeLabel="Close calculator"
        trailing={
          <PressScale
            onPress={() => calc.setShowFx((prev) => !prev)}
            haptic="selection"
            scaleTo={0.93}
            style={[styles.fxToggleBtn, { backgroundColor: calc.showFx ? c.cardTotalBg : c.inputBg }]}
            accessibilityLabel="Toggle currency converter"
            accessibilityState={{ selected: calc.showFx }}
          >
            <Ionicons name="swap-horizontal" size={14} color={calc.showFx ? primaryInk : c.textMuted} />
            <Text style={[styles.fxToggleText, { color: calc.showFx ? primaryInk : c.textMuted }]}>FX</Text>
          </PressScale>
        }
      />

      <ScrollView
        showsVerticalScrollIndicator={false}
        bounces={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.bodyScrollContent}
      >
        <View style={[styles.screen, compact && styles.screenCompact, { backgroundColor: c.cardTotalBg }]}>
          <Text numeric style={[styles.exprText, { color: c.textMuted }]} numberOfLines={1}>{calc.displayExpr}</Text>
          <Animated.View style={[styles.valWrap, readoutStyle]}>
            <Text
              display
              numeric
              style={[styles.valText, compact && styles.valTextCompact, { color: c.text }]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.48}
            >
              {calc.displayVal}
            </Text>
          </Animated.View>
        </View>

        <View style={[styles.toolsRow, compact && styles.toolsRowCompact]}>
          <View style={[styles.splitRail, { backgroundColor: c.inputBg }]}>
            {[1, 2, 3, 4, 5].map((num) => {
              const active = calc.splitCount === num;
              return (
                <PressScale
                  key={num}
                  onPress={() => calc.setSplitCount(num)}
                  haptic="selection"
                  scaleTo={0.92}
                  style={[styles.splitChip, compact && styles.splitChipCompact, active && { backgroundColor: c.cardTotalBg }]}
                  accessibilityLabel={num === 1 ? 'No split' : `Split by ${num}`}
                  accessibilityState={{ selected: active }}
                >
                  <Text numeric style={[styles.splitChipText, { color: active ? primaryInk : c.textMuted, fontWeight: active ? '700' : '500' }]}>
                    {num === 1 ? '1×' : `÷${num}`}
                  </Text>
                </PressScale>
              );
            })}
          </View>
          <PressScale
            onPress={calc.handleInsertAmount}
            haptic="medium"
            scaleTo={0.95}
            style={[styles.insertBtn, compact && styles.insertBtnCompact, { backgroundColor: c.primary }]}
            accessibilityLabel="Use calculated amount in Add Expense"
          >
            <Text style={[styles.insertBtnText, { color: c.onPrimary }]}>Use amount</Text>
            <Ionicons name="arrow-forward" size={14} color={c.onPrimary} />
          </PressScale>
        </View>

        {calc.showFx && (
          <CalculatorFxBar
            colors={c}
            currency={currency}
            currSymbol={currSymbol}
            fxFrom={calc.fxFrom}
            fxTo={calc.fxTo}
            isConverting={calc.isConverting}
            onCycleFrom={() => calc.setFxFrom(nextMajorCurrency)}
            onCycleTo={() => calc.setFxTo(nextMajorCurrency)}
            onSwap={() => { calc.setFxFrom(calc.fxTo); calc.setFxTo(calc.fxFrom); }}
            onConvert={(from, to) => void calc.handleConvertCurrency(from, to)}
            onQuickConvert={(from, to) => { calc.setFxFrom(from); calc.setFxTo(to); void calc.handleConvertCurrency(from, to); }}
          />
        )}

        <CalculatorKeypad
          colors={c}
          isLight={isLight}
          compact={compact}
          primaryInk={primaryInk}
          dangerInk={dangerInk}
          opActive={calc.opActive}
          onClear={calc.handleClear}
          onNegate={calc.handleNegate}
          onPercent={calc.handlePercent}
          onOperator={calc.handleOperator}
          onDigit={calc.handleDigit}
          onDecimal={calc.handleDecimal}
          onBackspace={calc.handleBackspace}
          onEquals={calc.handleEquals}
        />
      </ScrollView>
    </AnimatedSheetModal>
  );
};
