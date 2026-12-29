/**
 * @file keyboardLayouts.ts
 * @description Pure key-layout tables and text-mutation helpers for the in-app
 * touch keyboard (`AppKeyboardSheet`), covering QWERTY, symbols, email, numeric,
 * and decimal currency input modes.
 */

import type { KeyboardTypeOptions } from 'react-native';

export type AppKeyboardMode = 'qwerty' | 'numeric' | 'decimal' | 'email';

export interface KeyMutationOptions {
  mode: AppKeyboardMode;
  maxLength?: number;
}

export type KeyAction =
  | { type: 'insert'; text: string }
  | { type: 'backspace' }
  | { type: 'clear' };

export const QWERTY_ROWS: readonly (readonly string[])[] = [
  ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'],
  ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l'],
  ['z', 'x', 'c', 'v', 'b', 'n', 'm'],
];

export const SYMBOL_ROWS: readonly (readonly string[])[] = [
  ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'],
  ['@', '#', '$', '%', '&', '-', '+', '(', ')', '/'],
  ['*', '"', "'", ':', ';', '!', '?', '_', '.'],
];

export const EMAIL_QUICK_CHIPS: readonly string[] = ['@', '.com', '.in', '.org', '_'];

export const NUMERIC_KEYPAD_ROWS: readonly (readonly string[])[] = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['CLR', '0', 'BKSP'],
];

export const DECIMAL_KEYPAD_ROWS: readonly (readonly string[])[] = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['.', '0', 'BKSP'],
];

/** Maps a React Native `keyboardType` prop to the corresponding in-app keyboard layout mode. */
export function resolveKeyboardMode(keyboardType?: KeyboardTypeOptions): AppKeyboardMode {
  switch (keyboardType) {
    case 'decimal-pad':
      return 'decimal';
    case 'number-pad':
    case 'numeric':
    case 'phone-pad':
    case 'numbers-and-punctuation':
      return 'numeric';
    case 'email-address':
      return 'email';
    default:
      return 'qwerty';
  }
}

/**
 * Pure text-update reducer for in-app keyboard presses.
 * Enforces `maxLength` and decimal-point normalization in `decimal` mode.
 */
export function applyKeyInput(
  currentValue: string,
  action: KeyAction,
  options: KeyMutationOptions
): string {
  const safeCurrent = typeof currentValue === 'string' ? currentValue : '';

  if (action.type === 'clear') {
    return '';
  }

  if (action.type === 'backspace') {
    return safeCurrent.length > 0 ? safeCurrent.slice(0, -1) : '';
  }

  let addition = action.text;
  if (options.mode === 'decimal') {
    if (addition === '.') {
      if (safeCurrent.includes('.')) return safeCurrent;
      addition = safeCurrent.length === 0 ? '0.' : '.';
    } else if (!/^\d+$/.test(addition)) {
      return safeCurrent;
    }
  } else if (options.mode === 'numeric') {
    if (!/^\d+$/.test(addition)) return safeCurrent;
  }

  const next = safeCurrent + addition;
  if (typeof options.maxLength === 'number' && options.maxLength >= 0 && next.length > options.maxLength) {
    return next.slice(0, options.maxLength);
  }
  return next;
}
