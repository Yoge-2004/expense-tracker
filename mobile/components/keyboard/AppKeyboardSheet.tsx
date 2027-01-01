/**
 * @file AppKeyboardSheet.tsx
 * @description Theme-aware docked custom keyboard replacing the OS soft keyboard
 * on Android, iOS, and touch-primary web devices. Reports its live height so screens
 * and modals shrink cleanly above the keyboard without obscuring the active input.
 */

import React, { useCallback, useEffect, useState } from 'react';
import { LayoutChangeEvent, Pressable, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { ThemedText as Text } from '../primitives/ThemedText';
import { useAuth } from '../../context/auth/AuthContext';
import { useOptionalAppKeyboard } from '../../context/keyboard/AppKeyboardContext';
import { Colors } from '../../constants/theme';
import { EMAIL_QUICK_CHIPS, QWERTY_ROWS, SYMBOL_ROWS } from './keyboardLayouts';
import { AppKeypadView } from './AppKeypadView';
import { appKeyboardStyles as styles } from './appKeyboardStyles';

const MODE_LABELS: Record<string, string> = {
  qwerty: 'Keyboard',
  email: 'Email',
  numeric: 'Number',
  decimal: 'Amount',
};

/** Docked app-owned virtual keyboard rendered above screens whenever an input is focused. */
export const AppKeyboardSheet: React.FC = () => {
  const keyboard = useOptionalAppKeyboard();
  const { theme, themeColors } = useAuth();
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const compact = windowHeight < 720;
  const c = themeColors || Colors[theme];
  const [shifted, setShifted] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const [symbolsMode, setSymbolsMode] = useState(false);
  const session = keyboard?.activeSession ?? null;
  const reportHeight = keyboard?.reportKeyboardHeight;

  useEffect(() => {
    setShifted(false);
    setCapsLock(false);
    setSymbolsMode(false);
  }, [session?.id]);

  const handleSheetLayout = useCallback(
    (event: LayoutChangeEvent) => {
      reportHeight?.(event.nativeEvent.layout.height);
    },
    [reportHeight]
  );

  if (!keyboard?.isTouchOverrideEnabled || !session) return null;

  const haptic = () => { Haptics.selectionAsync().catch(() => {}); };

  const handleInsert = (char: string) => {
    haptic();
    const out = !symbolsMode && (shifted || capsLock) ? char.toUpperCase() : char;
    keyboard.dispatchKey({ type: 'insert', text: out });
    if (shifted && !capsLock) setShifted(false);
  };

  const handleBackspace = () => { haptic(); keyboard.dispatchKey({ type: 'backspace' }); };
  const handleClear = () => { haptic(); keyboard.dispatchKey({ type: 'clear' }); };
  const handleSubmit = () => { haptic(); keyboard.submitActive(); };

  const handleShiftPress = () => {
    haptic();
    if (capsLock) {
      setCapsLock(false);
      setShifted(false);
    } else if (shifted) {
      setCapsLock(true);
    } else {
      setShifted(true);
    }
  };

  const alphaRows = symbolsMode ? SYMBOL_ROWS : QWERTY_ROWS;
  const submitLabel =
    session.returnKeyType === 'search' ? 'Search' : session.returnKeyType === 'next' ? 'Next' : 'Done';
  const keyBaseStyle = compact ? [styles.key, { minHeight: 34 }] : styles.key;

  return (
    <View style={styles.overlay} pointerEvents="box-none">
      <View
        onLayout={handleSheetLayout}
        style={[
          styles.sheet,
          compact && { paddingTop: 4, gap: 4 },
          {
            backgroundColor: c.bg,
            borderTopColor: c.border,
            paddingBottom: Math.max(insets.bottom + (compact ? 4 : 6), compact ? 8 : 12),
          },
        ]}
      >
        <View style={[styles.toolbar, compact && { minHeight: 26 }]}>
          <View style={styles.toolbarLeft}>
            <Text style={[styles.modeBadge, { color: c.textMuted }]}>
              {MODE_LABELS[session.mode] || 'Keyboard'}
            </Text>
            {session.mode === 'email' &&
              EMAIL_QUICK_CHIPS.map((chip) => (
                <Pressable
                  key={chip}
                  onPress={() => handleInsert(chip)}
                  style={[styles.quickChip, { backgroundColor: c.surface, borderColor: c.border }]}
                >
                  <Text style={[styles.quickChipText, { color: c.text }]}>{chip}</Text>
                </Pressable>
              ))}
          </View>
          <Pressable
            onPress={() => { haptic(); keyboard.dismissKeyboard(); }}
            accessibilityRole="button"
            accessibilityLabel="Hide keyboard"
            style={[styles.dismissBtn, { backgroundColor: c.surface }]}
          >
            <Ionicons name="chevron-down-outline" size={18} color={c.textMuted} />
          </Pressable>
        </View>

        {session.mode === 'numeric' || session.mode === 'decimal' ? (
          <AppKeypadView
            mode={session.mode}
            colors={c}
            submitLabel={submitLabel}
            onInsert={handleInsert}
            onBackspace={handleBackspace}
            onClear={handleClear}
            onSubmit={handleSubmit}
          />
        ) : (
          <>
            {alphaRows.map((row, rowIdx) => (
              <View key={rowIdx} style={[styles.row, compact && { gap: 4 }]}>
                {rowIdx === 2 && !symbolsMode && (
                  <Pressable
                    onPress={handleShiftPress}
                    accessibilityRole="button"
                    accessibilityLabel="Shift"
                    style={({ pressed }) => [
                      keyBaseStyle,
                      styles.keyWide,
                      { backgroundColor: shifted || capsLock ? c.primary : c.surface, borderColor: c.border, opacity: pressed ? 0.75 : 1 },
                    ]}
                  >
                    <Ionicons
                      name={capsLock ? 'arrow-up-circle' : 'arrow-up-outline'}
                      size={18}
                      color={shifted || capsLock ? c.onPrimary : c.text}
                    />
                  </Pressable>
                )}

                {row.map((ch) => {
                  const display = !symbolsMode && (shifted || capsLock) ? ch.toUpperCase() : ch;
                  return (
                    <Pressable
                      key={ch}
                      onPress={() => handleInsert(ch)}
                      accessibilityRole="button"
                      accessibilityLabel={display}
                      style={({ pressed }) => [
                        keyBaseStyle,
                        { backgroundColor: c.card, borderColor: c.border, opacity: pressed ? 0.72 : 1 },
                      ]}
                    >
                      <Text style={[styles.keyText, compact && { fontSize: 15 }, { color: c.text }]}>{display}</Text>
                    </Pressable>
                  );
                })}

                {rowIdx === 2 && (
                  <Pressable
                    onPress={handleBackspace}
                    onLongPress={handleClear}
                    accessibilityRole="button"
                    accessibilityLabel="Backspace"
                    style={({ pressed }) => [
                      keyBaseStyle,
                      styles.keyWide,
                      { backgroundColor: c.surface, borderColor: c.border, opacity: pressed ? 0.75 : 1 },
                    ]}
                  >
                    <Ionicons name="backspace-outline" size={19} color={c.text} />
                  </Pressable>
                )}
              </View>
            ))}

            <View style={[styles.row, compact && { gap: 4 }]}>
              <Pressable
                onPress={() => { haptic(); setSymbolsMode((prev) => !prev); }}
                accessibilityRole="button"
                accessibilityLabel={symbolsMode ? 'Letters' : 'Numbers and symbols'}
                style={[keyBaseStyle, styles.keyWide, { backgroundColor: c.surface, borderColor: c.border }]}
              >
                <Text style={[styles.keyTextSm, { color: c.text }]}>{symbolsMode ? 'ABC' : '123'}</Text>
              </Pressable>

              <Pressable
                onPress={() => handleInsert(session.mode === 'email' ? '@' : ' ')}
                accessibilityRole="button"
                accessibilityLabel={session.mode === 'email' ? 'At sign' : 'Space'}
                style={[keyBaseStyle, styles.spaceKey, { backgroundColor: c.card, borderColor: c.border }]}
              >
                <Text style={[styles.keyTextSm, { color: c.textMuted }]}>{session.mode === 'email' ? '@' : 'space'}</Text>
              </Pressable>

              <Pressable
                onPress={() => handleInsert('.')}
                accessibilityRole="button"
                accessibilityLabel="Period"
                style={[keyBaseStyle, { backgroundColor: c.surface, borderColor: c.border }]}
              >
                <Text style={[styles.keyText, { color: c.text }]}>.</Text>
              </Pressable>

              <Pressable
                onPress={handleSubmit}
                accessibilityRole="button"
                accessibilityLabel={submitLabel}
                style={({ pressed }) => [
                  keyBaseStyle,
                  styles.submitKey,
                  { backgroundColor: c.primary, borderColor: c.primary, opacity: pressed ? 0.85 : 1 },
                ]}
              >
                <Text style={[styles.keyTextSm, { color: c.onPrimary }]}>{submitLabel}</Text>
              </Pressable>
            </View>
          </>
        )}
      </View>
    </View>
  );
};
