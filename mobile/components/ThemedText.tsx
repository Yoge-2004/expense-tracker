import React, { forwardRef } from 'react';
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
import { useOptionalActiveFonts } from '../context/PreferencesContext';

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
}

/**
 * Applies the active Appearance Studio font pairing while stripping `fontWeight` on static
 * bundled font files so Android/iOS render the true optical glyph instead of faux-bold or Roboto.
 */
export const ThemedText = forwardRef<React.ElementRef<typeof NativeText>, ThemedTextProps>(
  ({ style, numeric, display, ...props }, ref) => {
    const activeFonts = useOptionalActiveFonts();
    const flattenedStyle = (StyleSheet.flatten(style as StyleProp<TextStyle>) || {}) as TextStyle;
    const fontFamily = display
      ? (typeof flattenedStyle.fontFamily === 'string' && flattenedStyle.fontFamily.length > 0
          ? flattenedStyle.fontFamily
          : activeFonts.display)
      : fontForWeight(activeFonts, flattenedStyle);
    const isStaticFont = typeof fontFamily === 'string' && fontFamily.length > 0 && fontFamily !== 'System';
    const isDisplaySize = display || Number(flattenedStyle.fontSize || 0) >= 22;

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
      />
    );
  }
);

ThemedText.displayName = 'ThemedText';

export const ThemedTextInput = forwardRef<React.ElementRef<typeof NativeTextInput>, TextInputProps>(
  ({ style, ...props }, ref) => {
    const activeFonts = useOptionalActiveFonts();
    const flattenedStyle = (StyleSheet.flatten(style as StyleProp<TextStyle>) || {}) as TextStyle;
    const fontFamily = fontForWeight(activeFonts, flattenedStyle);
    const isStaticFont = typeof fontFamily === 'string' && fontFamily.length > 0 && fontFamily !== 'System';

    return (
      <NativeTextInput
        {...props}
        ref={ref}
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

export default ThemedText;
