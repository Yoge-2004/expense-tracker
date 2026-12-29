/**
 * @file ThemedText.tsx
 * @description Theme-aware text primitives applying the active Appearance Studio font pairing,
 * tabular numerals, optical display metrics, and automatic System glyph fallback for currency,
 * arrow, math, and check symbols when display or custom `.ttf`/`.otf` fonts are active.
 */

import React, { forwardRef, useEffect, useId, useRef } from 'react';
import {
  Platform,
  StyleProp,
  StyleSheet,
  Text as NativeText,
  TextInput as NativeTextInput,
  TextInputProps,
  TextProps,
  TextStyle,
} from 'react-native';
import { useOptionalActiveFonts } from '../../context/theme/PreferencesContext';
import { useOptionalAppKeyboard } from '../../context/keyboard/AppKeyboardContext';
import { resolveKeyboardMode } from '../keyboard/keyboardLayouts';
import { hasSpecialSymbol, splitSymbolRuns } from '../../utils/textSymbols';

/** Resolves the active custom or system font family name corresponding to a numeric or named font weight. */
export function fontForWeight(fonts: ReturnType<typeof useOptionalActiveFonts>, style: TextStyle): string {
  if (typeof style.fontFamily === 'string' && style.fontFamily.length > 0) return style.fontFamily;
  const weight = style.fontWeight === 'bold'
    ? 700
    : typeof style.fontWeight === 'string'
      ? Number.parseInt(style.fontWeight, 10)
      : style.fontWeight;
  if (Number(style.fontSize || 0) >= 22) {
    return Number(weight) >= 600 || weight === undefined ? fonts.display : fonts.displaySemiBold;
  }
  if (Number(weight) >= 700) return fonts.bodyBold;
  if (Number(weight) >= 600) return fonts.bodySemiBold;
  if (Number(weight) >= 500) return fonts.bodyMedium;
  return fonts.body;
}

export interface ThemedTextProps extends TextProps {
  /** Aligns digit widths so monetary amounts and counts never jitter on updates. */
  numeric?: boolean;
  /** Forces the active display typeface (e.g. Fraunces optical serif) regardless of fontSize. */
  display?: boolean;
  /** Disable automatic system-font fallback for currency/math/arrow symbols (rare). */
  disableSymbolFallback?: boolean;
}

function renderSymbolSafeChildren(
  children: React.ReactNode,
  needsFallback: boolean
): React.ReactNode {
  if (!needsFallback) return children;
  if (typeof children === 'string') {
    if (!hasSpecialSymbol(children)) return children;
    const runs = splitSymbolRuns(children);
    if (runs.length === 1 && !runs[0].isSymbol) return children;
    return runs.map((run, idx) =>
      run.isSymbol ? (
        <NativeText key={idx} style={styles.symbolFallback}>
          {run.text}
        </NativeText>
      ) : (
        run.text
      )
    );
  }
  if (Array.isArray(children)) {
    let changed = false;
    const mapped = children.map((child, idx) => {
      if (typeof child === 'string' && hasSpecialSymbol(child)) {
        changed = true;
        return (
          <React.Fragment key={idx}>
            {splitSymbolRuns(child).map((run, rIdx) =>
              run.isSymbol ? (
                <NativeText key={rIdx} style={styles.symbolFallback}>
                  {run.text}
                </NativeText>
              ) : (
                run.text
              )
            )}
          </React.Fragment>
        );
      }
      return child;
    });
    return changed ? mapped : children;
  }
  return children;
}

export const ThemedText = forwardRef<React.ElementRef<typeof NativeText>, ThemedTextProps>(
  ({ style, numeric, display, disableSymbolFallback = false, children, ...props }, ref) => {
    const activeFonts = useOptionalActiveFonts();
    const flattenedStyle = (StyleSheet.flatten(style as StyleProp<TextStyle>) || {}) as TextStyle;
    const fontFamily = display
      ? (typeof flattenedStyle.fontFamily === 'string' && flattenedStyle.fontFamily.length > 0
          ? flattenedStyle.fontFamily
          : activeFonts.display)
      : fontForWeight(activeFonts, flattenedStyle);
    const isStaticFont = typeof fontFamily === 'string' && fontFamily.length > 0 && fontFamily !== 'System';
    const isDisplaySize = display || Number(flattenedStyle.fontSize || 0) >= 22;
    const isCustomOrDisplayFont =
      isStaticFont &&
      (fontFamily.startsWith('UserCustom_') || fontFamily.startsWith('Fraunces_'));

    const safeChildren = renderSymbolSafeChildren(
      children,
      !disableSymbolFallback && isCustomOrDisplayFont
    );

    return (
      <NativeText
        {...props}
        ref={ref}
        style={[
          style,
          { fontFamily },
          isStaticFont ? { fontWeight: undefined } : undefined,
          numeric ? { fontVariant: ['tabular-nums'] } : undefined,
          Platform.OS === 'android' && isDisplaySize ? { includeFontPadding: false } : undefined,
        ]}
      >
        {safeChildren}
      </NativeText>
    );
  }
);

ThemedText.displayName = 'ThemedText';

export const ThemedTextInput = forwardRef<React.ElementRef<typeof NativeTextInput>, TextInputProps>(
  ({ style, onFocus, onBlur, onChangeText, onSubmitEditing, value, defaultValue, keyboardType, maxLength, returnKeyType, editable, showSoftInputOnFocus, ...props }, ref) => {
    const activeFonts = useOptionalActiveFonts();
    const appKeyboard = useOptionalAppKeyboard();
    const blurInputFn = appKeyboard?.blurInput;
    const syncInputValueFn = appKeyboard?.syncInputValue;
    const inputId = useId();
    const innerRef = useRef<React.ElementRef<typeof NativeTextInput> | null>(null);
    const latestValueRef = useRef<string>(typeof value === 'string' ? value : typeof defaultValue === 'string' ? defaultValue : '');
    const flattenedStyle = (StyleSheet.flatten(style as StyleProp<TextStyle>) || {}) as TextStyle;
    const fontFamily = fontForWeight(activeFonts, flattenedStyle);
    const isStaticFont = typeof fontFamily === 'string' && fontFamily.length > 0 && fontFamily !== 'System';
    const overrideSoftKeyboard = Boolean(appKeyboard?.isTouchOverrideEnabled) && editable !== false;

    useEffect(() => {
      if (typeof value === 'string') {
        latestValueRef.current = value;
        syncInputValueFn?.(inputId, value);
      }
    }, [value, syncInputValueFn, inputId]);

    // Depend only on stable blurInputFn (never the whole context object, which changes
    // every time activeSession updates and would immediately self-dismiss on focus).
    useEffect(() => () => {
      blurInputFn?.(inputId);
    }, [blurInputFn, inputId]);

    const attachRef = (node: React.ElementRef<typeof NativeTextInput> | null) => {
      innerRef.current = node;
      if (typeof ref === 'function') ref(node);
      else if (ref) (ref as React.MutableRefObject<React.ElementRef<typeof NativeTextInput> | null>).current = node;
    };
  const openAppKeyboard = (eventArg: unknown) => { if (!overrideSoftKeyboard || !appKeyboard) return;
            appKeyboard.focusInput({
              id: inputId,
              mode: resolveKeyboardMode(keyboardType),
              value: typeof value === 'string' ? value : latestValueRef.current,
              maxLength,
              returnKeyType,
              onChangeText: (next) => {
                latestValueRef.current = next;
                onChangeText?.(next);
              },
              onSubmitEditing: onSubmitEditing ? () => onSubmitEditing(eventArg as never) : undefined,
              blur: () => innerRef.current?.blur(),
            });
          };
    return (
      <NativeTextInput
        {...props}
        ref={attachRef}
        value={value}
        defaultValue={defaultValue}
        keyboardType={keyboardType}
        maxLength={maxLength}
        returnKeyType={returnKeyType}
        editable={editable}
        showSoftInputOnFocus={overrideSoftKeyboard ? false : showSoftInputOnFocus}
        onChangeText={(next) => {
          latestValueRef.current = next;
          appKeyboard?.syncInputValue(inputId, next);
          onChangeText?.(next);
        }}
        onPressIn={(e) => { openAppKeyboard(e); props.onPressIn?.(e); }} onFocus={(e) => {
        openAppKeyboard(e);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          appKeyboard?.blurInput(inputId);
          onBlur?.(e);
        }}
        onSubmitEditing={onSubmitEditing}
        style={[
          style,
          { fontFamily },
          isStaticFont ? { fontWeight: undefined } : undefined,
        ]}
      />
    );
  }
);

ThemedTextInput.displayName = 'ThemedTextInput';

const styles = StyleSheet.create({
  symbolFallback: {
    fontFamily: Platform.select({ ios: 'System', android: 'Roboto', default: 'System' }),
  },
});

export default ThemedText;
