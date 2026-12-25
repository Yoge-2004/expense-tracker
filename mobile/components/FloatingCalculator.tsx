/**
 * @file FloatingCalculator.tsx
 * @description Tactile Editorial Luxury calculator sheet opened cleanly from the Dashboard header.
 * Powered by UI-thread Reanimated 4 springs, press-scale feedback, haptics, bill splitting,
 * bidirectional live FX conversion, and 1-tap "Use amount" into Add Expense.
 */

import React, { useState, useEffect, useCallback } from 'react';
import {
  StyleSheet,
  View,
  ScrollView,
  DeviceEventEmitter,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { ThemedText as Text } from './ThemedText';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter, useSegments } from 'expo-router';
import { useAuth } from '../context/AuthContext';
import { usePreferences } from '../context/PreferencesContext';
import { ensureColorContrast } from '../constants/theme';
import { getCurrencySymbol, getExchangeRate } from '../services/currency';
import { OPEN_CALCULATOR_EVENT } from '../utils/calculatorEvents';
import { AnimatedSheetModal, ModalHeader, PressScale, UI_EASE_OUT } from './ui';

const MAJOR_CURRENCIES = ['USD', 'INR', 'EUR', 'GBP', 'AED', 'CAD', 'AUD', 'JPY', 'SGD', 'SAR', 'CHF', 'CNY'] as const;

function safeMath(a: string, b: string, op: string): string {
  const numA = Number.parseFloat(a);
  const numB = Number.parseFloat(b);
  if (Number.isNaN(numA) || Number.isNaN(numB)) return String(numA || 0);

  let result = 0;
  switch (op) {
    case '+':
      result = numA + numB;
      break;
    case '−':
    case '-':
      result = numA - numB;
      break;
    case '×':
    case '*':
      result = numA * numB;
      break;
    case '÷':
    case '/':
      if (numB === 0) return 'Error';
      result = numA / numB;
      break;
    default:
      return String(numB);
  }

  // Prevent IEEE-754 precision artifacts (e.g. 0.1 + 0.2 = 0.3)
  return String(Math.round((result + Number.EPSILON) * 100000000) / 100000000);
}

function formatReadout(raw: string): string {
  if (raw === 'Error' || raw === '' || raw.endsWith('.')) return raw;
  const num = Number.parseFloat(raw);
  if (Number.isNaN(num)) return raw;
  if (raw.includes('.')) {
    const [intPart, decPart] = raw.split('.');
    const intFormatted = Number.parseInt(intPart, 10).toLocaleString('en-IN');
    return `${raw.startsWith('-') && !intFormatted.startsWith('-') ? '-' : ''}${intFormatted}.${decPart}`;
  }
  return num.toLocaleString('en-IN');
}

export const FloatingCalculator: React.FC = () => {
  const { token, currency } = useAuth();
  const { theme, themeColors: c } = usePreferences();
  const isLight = theme === 'light';
  const currSymbol = getCurrencySymbol(currency);
  const router = useRouter();
  const segments = useSegments();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();

  const [isOpen, setIsOpen] = useState(false);
  const [currentVal, setCurrentVal] = useState('0');
  const [prevVal, setPrevVal] = useState<string | null>(null);
  const [operator, setOperator] = useState<string | null>(null);
  const [exprStr, setExprStr] = useState('');
  const [isNewNum, setIsNewNum] = useState(true);
  const [splitCount, setSplitCount] = useState(1);
  const [showFx, setShowFx] = useState(false);
  const [isConverting, setIsConverting] = useState(false);
  const [fxFrom, setFxFrom] = useState<string>('USD');
  const [fxTo, setFxTo] = useState<string>(currency || 'INR');

  // Subtle result pop on '=' / FX convert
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

  const handleDigit = useCallback(
    (d: string) => {
      if (splitCount > 1) setSplitCount(1);
      if (isNewNum || currentVal === '0' || currentVal === 'Error') {
        setCurrentVal(d);
        setIsNewNum(false);
      } else if (currentVal.length < 13) {
        setCurrentVal((prev) => prev + d);
      }
    },
    [currentVal, isNewNum, splitCount]
  );

  const handleDecimal = useCallback(() => {
    if (splitCount > 1) setSplitCount(1);
    if (isNewNum || currentVal === 'Error') {
      setCurrentVal('0.');
      setIsNewNum(false);
    } else if (!currentVal.includes('.')) {
      setCurrentVal((prev) => prev + '.');
    }
  }, [currentVal, isNewNum, splitCount]);

  const handleOperator = useCallback(
    (op: string) => {
      if (splitCount > 1) setSplitCount(1);
      if (operator && !isNewNum) {
        const res = safeMath(prevVal || '0', currentVal, operator);
        setCurrentVal(res);
        setPrevVal(res);
        setExprStr(`${formatReadout(res)} ${op}`);
      } else {
        setPrevVal(currentVal);
        setExprStr(`${formatReadout(currentVal)} ${op}`);
      }
      setOperator(op);
      setIsNewNum(true);
    },
    [currentVal, prevVal, operator, isNewNum, splitCount]
  );

  const handleEquals = useCallback(() => {
    if (splitCount > 1) return;
    if (operator && prevVal !== null) {
      const res = safeMath(prevVal, currentVal, operator);
      setExprStr(`${formatReadout(prevVal)} ${operator} ${formatReadout(currentVal)} =`);
      setCurrentVal(res);
      setPrevVal(null);
      setOperator(null);
      setIsNewNum(true);
      pulseReadout();
    }
  }, [operator, prevVal, currentVal, splitCount, pulseReadout]);

  const handleClear = useCallback(() => {
    setCurrentVal('0');
    setPrevVal(null);
    setOperator(null);
    setExprStr('');
    setIsNewNum(true);
    setSplitCount(1);
  }, []);

  const handleBackspace = useCallback(() => {
    if (splitCount > 1) {
      setSplitCount(1);
      return;
    }
    if (isNewNum || currentVal === 'Error') {
      setCurrentVal('0');
      return;
    }
    setCurrentVal((prev) => (prev.length > 1 ? prev.slice(0, -1) : '0'));
  }, [currentVal, isNewNum, splitCount]);

  const handleNegate = useCallback(() => {
    if (currentVal !== '0' && currentVal !== 'Error') {
      setCurrentVal((prev) => (prev.startsWith('-') ? prev.slice(1) : '-' + prev));
    }
  }, [currentVal]);

  const handlePercent = useCallback(() => {
    const num = Number.parseFloat(currentVal);
    if (!Number.isNaN(num)) {
      setCurrentVal(String(Number((num / 100).toPrecision(12))));
      setIsNewNum(true);
      pulseReadout();
    }
  }, [currentVal, pulseReadout]);

  const handleConvertCurrency = useCallback(
    async (fromCode: string, toCode?: string) => {
      const num = Number.parseFloat(currentVal);
      if (Number.isNaN(num) || num === 0) return;

      const targetCurr = toCode || fxTo || currency || 'INR';
      setIsConverting(true);
      try {
        const rate = await getExchangeRate(fromCode, targetCurr);
        const converted = Math.round((num * rate + Number.EPSILON) * 100) / 100;
        const targetSymbol = getCurrencySymbol(targetCurr);
        const rateStr = rate < 0.01 ? rate.toFixed(4) : (rate < 1 ? rate.toFixed(3) : rate.toFixed(2));
        setExprStr(`${formatReadout(String(num))} ${fromCode} · 1 = ${targetSymbol}${rateStr}`);
        setCurrentVal(String(converted));
        setIsNewNum(true);
        pulseReadout();
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      } catch (e) {
        console.warn('Currency conversion failed:', e);
      } finally {
        setIsConverting(false);
      }
    },
    [currentVal, fxTo, currency, pulseReadout]
  );

  const handleInsertAmount = useCallback(() => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    let finalAmount = currentVal;
    if (splitCount > 1 && !Number.isNaN(Number.parseFloat(currentVal))) {
      finalAmount = String(
        Math.round(((Number.parseFloat(currentVal) / splitCount) + Number.EPSILON) * 100) / 100
      );
    }
    setIsOpen(false);
    router.push({
      pathname: '/(tabs)/add-expense',
      params: { amount: finalAmount },
    });
  }, [currentVal, splitCount, router]);

  useEffect(() => {
    const sub = DeviceEventEmitter.addListener(OPEN_CALCULATOR_EVENT, () => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      setIsOpen(true);
    });
    return () => sub.remove();
  }, []);

  const isAuthScreen = ['login', 'register', 'forgot-password'].includes(segments[0] as string);
  if (!token || isAuthScreen) return null;

  const displayRaw =
    splitCount > 1 && !Number.isNaN(Number.parseFloat(currentVal))
      ? String(Math.round(((Number.parseFloat(currentVal) / splitCount) + Number.EPSILON) * 100) / 100)
      : currentVal;

  const displayVal = formatReadout(displayRaw);
  const displayExpr =
    splitCount > 1
      ? `${formatReadout(currentVal)} ÷ ${splitCount} people`
      : operator && prevVal !== null
        ? `${formatReadout(prevVal)} ${operator} ${isNewNum ? '' : formatReadout(currentVal)}`
        : exprStr || ' ';

  const primaryInk = ensureColorContrast(c.primary, c.cardTotalBg, 4.5);
  const dangerInk = ensureColorContrast(c.danger, c.cardTotalBg, 4.5);
  const opActive = (op: string) => operator === op && isNewNum;

  return (
    <AnimatedSheetModal
      visible={isOpen}
      onClose={() => setIsOpen(false)}
      handleColor={c.textMuted + '40'}
      sheetStyle={[
        styles.sheet,
        {
          backgroundColor: c.surface,
          maxWidth: 440,
          paddingBottom: Math.max(insets.bottom + 12, 22),
        },
      ]}
    >
      {/* Header */}
      <ModalHeader
        colors={c}
        title="Calculator"
        icon="calculator-outline"
        onClose={() => setIsOpen(false)}
        closeLabel="Close calculator"
        trailing={
          <PressScale
            onPress={() => setShowFx((prev) => !prev)}
            haptic="selection"
            scaleTo={0.93}
            style={[
              styles.fxToggleBtn,
              { backgroundColor: showFx ? c.cardTotalBg : c.inputBg },
            ]}
            accessibilityLabel="Toggle currency converter"
            accessibilityState={{ selected: showFx }}
          >
            <Ionicons
              name="swap-horizontal"
              size={14}
              color={showFx ? primaryInk : c.textMuted}
            />
            <Text style={[styles.fxToggleText, { color: showFx ? primaryInk : c.textMuted }]}>FX</Text>
          </PressScale>
        }
      />

      {/* Borderless Tonal Display */}
      <View style={[styles.screen, { backgroundColor: c.cardTotalBg }]}>
        <Text numeric style={[styles.exprText, { color: c.textMuted }]} numberOfLines={1}>
          {displayExpr}
        </Text>
        <Animated.View style={[styles.valWrap, readoutStyle]}>
          <Text
            display
            numeric
            style={[styles.valText, { color: c.text }]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.48}
          >
            {displayVal}
          </Text>
        </Animated.View>
      </View>

      {/* Split & Use Amount Action Row */}
      <View style={styles.toolsRow}>
        <View style={[styles.splitRail, { backgroundColor: c.inputBg }]}>
          {[1, 2, 3, 4, 5].map((num) => {
            const active = splitCount === num;
            return (
              <PressScale
                key={num}
                onPress={() => setSplitCount(num)}
                haptic="selection"
                scaleTo={0.92}
                style={[
                  styles.splitChip,
                  active && { backgroundColor: c.cardTotalBg },
                ]}
                accessibilityLabel={num === 1 ? 'No split' : `Split by ${num}`}
                accessibilityState={{ selected: active }}
              >
                <Text
                  numeric
                  style={[
                    styles.splitChipText,
                    { color: active ? primaryInk : c.textMuted, fontWeight: active ? '700' : '500' },
                  ]}
                >
                  {num === 1 ? '1×' : `÷${num}`}
                </Text>
              </PressScale>
            );
          })}
        </View>

        <PressScale
          onPress={handleInsertAmount}
          haptic="medium"
          scaleTo={0.95}
          style={[styles.insertBtn, { backgroundColor: c.primary }]}
          accessibilityLabel="Use calculated amount in Add Expense"
        >
          <Text style={[styles.insertBtnText, { color: c.onPrimary }]}>Use amount</Text>
          <Ionicons name="arrow-forward" size={14} color={c.onPrimary} />
        </PressScale>
      </View>

      {/* Collapsible FX Bar */}
      {showFx && (
        <View style={[styles.fxPanel, { backgroundColor: c.inputBg }]}>
          <View style={styles.fxRow}>
            <PressScale
              onPress={() => setFxFrom((prev) => MAJOR_CURRENCIES[(MAJOR_CURRENCIES.indexOf(prev as typeof MAJOR_CURRENCIES[number]) + 1) % MAJOR_CURRENCIES.length])}
              haptic="selection"
              style={[styles.fxSelect, { backgroundColor: c.card }]}
              accessibilityLabel="Change source currency"
            >
              <Text numeric style={[styles.fxSelectText, { color: c.text }]}>{fxFrom}</Text>
            </PressScale>

            <PressScale
              onPress={() => {
                setFxFrom(fxTo);
                setFxTo(fxFrom);
              }}
              haptic="light"
              scaleTo={0.88}
              style={[styles.fxSwap, { backgroundColor: c.card }]}
              accessibilityLabel="Swap currencies"
            >
              <Ionicons name="swap-horizontal" size={15} color={ensureColorContrast(c.primary, c.card, 4.5)} />
            </PressScale>

            <PressScale
              onPress={() => setFxTo((prev) => MAJOR_CURRENCIES[(MAJOR_CURRENCIES.indexOf(prev as typeof MAJOR_CURRENCIES[number]) + 1) % MAJOR_CURRENCIES.length])}
              haptic="selection"
              style={[styles.fxSelect, { backgroundColor: c.card }]}
              accessibilityLabel="Change target currency"
            >
              <Text numeric style={[styles.fxSelectText, { color: c.text }]}>{fxTo}</Text>
            </PressScale>

            <PressScale
              disabled={isConverting}
              onPress={() => void handleConvertCurrency(fxFrom, fxTo)}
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
            {[
              { from: 'USD', to: currency || 'INR', label: `USD → ${currSymbol}` },
              { from: 'EUR', to: currency || 'INR', label: `EUR → ${currSymbol}` },
              { from: 'GBP', to: currency || 'INR', label: `GBP → ${currSymbol}` },
              { from: 'AED', to: currency || 'INR', label: `AED → ${currSymbol}` },
              { from: currency || 'INR', to: 'USD', label: `${currSymbol} → USD` },
              { from: 'SGD', to: currency || 'INR', label: `SGD → ${currSymbol}` },
              { from: 'JPY', to: currency || 'INR', label: `JPY → ${currSymbol}` },
            ].map((item) => (
              <PressScale
                key={item.label}
                disabled={isConverting}
                onPress={() => {
                  setFxFrom(item.from);
                  setFxTo(item.to);
                  void handleConvertCurrency(item.from, item.to);
                }}
                haptic="selection"
                style={[styles.fxQuickChip, { backgroundColor: c.card, opacity: isConverting ? 0.6 : 1 }]}
              >
                <Text numeric style={[styles.fxQuickText, { color: ensureColorContrast(c.primary, c.card, 4.5) }]}>
                  {item.label}
                </Text>
              </PressScale>
            ))}
          </ScrollView>
        </View>
      )}

      {/* Tactile Borderless Keypad Grid */}
      <View style={styles.keypad}>
        {/* Row 1 */}
        <View style={styles.keyRow}>
          <PressScale onPress={handleClear} haptic="medium" scaleTo={0.92} style={[styles.key, { backgroundColor: isLight ? c.danger + '16' : c.cardTotalBg }]}>
            <Text style={[styles.funcText, { color: dangerInk }]}>AC</Text>
          </PressScale>
          <PressScale onPress={handleNegate} haptic="light" scaleTo={0.92} style={[styles.key, { backgroundColor: c.fillStrong }]}>
            <Text style={[styles.funcText, { color: c.text }]}>±</Text>
          </PressScale>
          <PressScale onPress={handlePercent} haptic="light" scaleTo={0.92} style={[styles.key, { backgroundColor: c.fillStrong }]}>
            <Text style={[styles.funcText, { color: c.text }]}>%</Text>
          </PressScale>
          <PressScale
            onPress={() => handleOperator('÷')}
            haptic="light"
            scaleTo={0.92}
            style={[styles.key, { backgroundColor: opActive('÷') ? c.primary : c.cardTotalBg }]}
          >
            <Text style={[styles.opText, { color: opActive('÷') ? c.onPrimary : primaryInk }]}>÷</Text>
          </PressScale>
        </View>

        {/* Row 2 */}
        <View style={styles.keyRow}>
          {(['7', '8', '9'] as const).map((d) => (
            <PressScale key={d} onPress={() => handleDigit(d)} haptic="light" scaleTo={0.92} style={[styles.key, { backgroundColor: c.inputBg }]}>
              <Text numeric style={[styles.digitText, { color: c.text }]}>{d}</Text>
            </PressScale>
          ))}
          <PressScale
            onPress={() => handleOperator('×')}
            haptic="light"
            scaleTo={0.92}
            style={[styles.key, { backgroundColor: opActive('×') ? c.primary : c.cardTotalBg }]}
          >
            <Text style={[styles.opText, { color: opActive('×') ? c.onPrimary : primaryInk }]}>×</Text>
          </PressScale>
        </View>

        {/* Row 3 */}
        <View style={styles.keyRow}>
          {(['4', '5', '6'] as const).map((d) => (
            <PressScale key={d} onPress={() => handleDigit(d)} haptic="light" scaleTo={0.92} style={[styles.key, { backgroundColor: c.inputBg }]}>
              <Text numeric style={[styles.digitText, { color: c.text }]}>{d}</Text>
            </PressScale>
          ))}
          <PressScale
            onPress={() => handleOperator('−')}
            haptic="light"
            scaleTo={0.92}
            style={[styles.key, { backgroundColor: opActive('−') ? c.primary : c.cardTotalBg }]}
          >
            <Text style={[styles.opText, { color: opActive('−') ? c.onPrimary : primaryInk }]}>−</Text>
          </PressScale>
        </View>

        {/* Row 4 */}
        <View style={styles.keyRow}>
          {(['1', '2', '3'] as const).map((d) => (
            <PressScale key={d} onPress={() => handleDigit(d)} haptic="light" scaleTo={0.92} style={[styles.key, { backgroundColor: c.inputBg }]}>
              <Text numeric style={[styles.digitText, { color: c.text }]}>{d}</Text>
            </PressScale>
          ))}
          <PressScale
            onPress={() => handleOperator('+')}
            haptic="light"
            scaleTo={0.92}
            style={[styles.key, { backgroundColor: opActive('+') ? c.primary : c.cardTotalBg }]}
          >
            <Text style={[styles.opText, { color: opActive('+') ? c.onPrimary : primaryInk }]}>+</Text>
          </PressScale>
        </View>

        {/* Row 5 */}
        <View style={styles.keyRow}>
          <PressScale onPress={() => handleDigit('0')} haptic="light" scaleTo={0.92} style={[styles.key, { backgroundColor: c.inputBg }]}>
            <Text numeric style={[styles.digitText, { color: c.text }]}>0</Text>
          </PressScale>
          <PressScale onPress={handleDecimal} haptic="light" scaleTo={0.92} style={[styles.key, { backgroundColor: c.inputBg }]}>
            <Text numeric style={[styles.digitText, { color: c.text }]}>.</Text>
          </PressScale>
          <PressScale onPress={handleBackspace} haptic="light" scaleTo={0.92} style={[styles.key, { backgroundColor: c.fillStrong }]} accessibilityLabel="Backspace">
            <Ionicons name="backspace-outline" size={22} color={c.text} />
          </PressScale>
          <PressScale onPress={handleEquals} haptic="medium" scaleTo={0.92} style={[styles.key, { backgroundColor: c.primary }]} accessibilityLabel="Equals">
            <Text style={[styles.opText, { color: c.onPrimary }]}>=</Text>
          </PressScale>
        </View>
      </View>
    </AnimatedSheetModal>
  );
};

const styles = StyleSheet.create({
  sheet: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 18,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 6,
    paddingBottom: 12,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    fontSize: 22,
    lineHeight: 28,
    letterSpacing: -0.4,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  fxToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    height: 34,
    borderRadius: 999,
  },
  fxToggleText: {
    fontSize: 12,
    fontWeight: '700',
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    justifyContent: 'center',
    alignItems: 'center',
  },
  screen: {
    borderRadius: 22,
    paddingHorizontal: 20,
    paddingVertical: 16,
    marginBottom: 12,
    minHeight: 102,
    alignItems: 'flex-end',
    justifyContent: 'flex-end',
  },
  exprText: {
    fontFamily: 'IBMPlexMono_500Medium',
    fontSize: 13,
    marginBottom: 4,
  },
  valWrap: {
    width: '100%',
    alignItems: 'flex-end',
  },
  valText: {
    fontSize: 44,
    lineHeight: 50,
    letterSpacing: -1.2,
    textAlign: 'right',
  },
  toolsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 14,
  },
  splitRail: {
    flex: 1,
    flexDirection: 'row',
    borderRadius: 999,
    padding: 3,
    gap: 2,
  },
  splitChip: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 7,
    borderRadius: 999,
    minHeight: 34,
  },
  splitChipText: {
    fontFamily: 'IBMPlexMono_600SemiBold',
    fontSize: 12,
  },
  insertBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 15,
    minHeight: 40,
    borderRadius: 999,
    flexShrink: 0,
  },
  insertBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  fxPanel: {
    borderRadius: 18,
    padding: 10,
    gap: 8,
    marginBottom: 14,
  },
  fxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  fxSelect: {
    flex: 1,
    height: 36,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fxSelectText: {
    fontFamily: 'IBMPlexMono_600SemiBold',
    fontSize: 12.5,
  },
  fxSwap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fxConvertBtn: {
    paddingHorizontal: 15,
    height: 36,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fxConvertText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  fxQuickScroll: {
    gap: 6,
  },
  fxQuickChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
  },
  fxQuickText: {
    fontFamily: 'IBMPlexMono_600SemiBold',
    fontSize: 11,
  },
  keypad: {
    gap: 10,
  },
  keyRow: {
    flexDirection: 'row',
    gap: 10,
  },
  key: {
    flex: 1,
    height: 58,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
  },
  digitText: {
    fontFamily: 'IBMPlexMono_600SemiBold',
    fontSize: 22,
  },
  funcText: {
    fontSize: 18,
    fontWeight: '600',
  },
  opText: {
    fontSize: 26,
    fontWeight: '600',
  },
});
