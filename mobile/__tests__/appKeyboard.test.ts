/**
 * Unit tests for the in-app touch keyboard layout mapping, text mutation reducer,
 * and touch-device detection.
 */
import { Platform } from 'react-native';
import {
  applyKeyInput,
  DECIMAL_KEYPAD_ROWS,
  EMAIL_QUICK_CHIPS,
  NUMERIC_KEYPAD_ROWS,
  QWERTY_ROWS,
  resolveKeyboardMode,
  SYMBOL_ROWS,
} from '../components/keyboard/keyboardLayouts';
import { detectTouchKeyboardOverride } from '../context/keyboard/AppKeyboardContext';

describe('keyboardLayouts', () => {
  it('maps React Native keyboardType props to the right in-app keyboard modes', () => {
    expect(resolveKeyboardMode('decimal-pad')).toBe('decimal');
    expect(resolveKeyboardMode('number-pad')).toBe('numeric');
    expect(resolveKeyboardMode('numeric')).toBe('numeric');
    expect(resolveKeyboardMode('phone-pad')).toBe('numeric');
    expect(resolveKeyboardMode('email-address')).toBe('email');
    expect(resolveKeyboardMode('default')).toBe('qwerty');
    expect(resolveKeyboardMode(undefined)).toBe('qwerty');
  });

  it('inserts, backspaces, clears, and enforces maxLength in qwerty and email modes', () => {
    expect(applyKeyInput('', { type: 'insert', text: 'a' }, { mode: 'qwerty' })).toBe('a');
    expect(applyKeyInput('user', { type: 'insert', text: '@mail.com' }, { mode: 'email' })).toBe('user@mail.com');
    expect(applyKeyInput('abc', { type: 'backspace' }, { mode: 'qwerty' })).toBe('ab');
    expect(applyKeyInput('', { type: 'backspace' }, { mode: 'qwerty' })).toBe('');
    expect(applyKeyInput('hello', { type: 'clear' }, { mode: 'qwerty' })).toBe('');
    expect(applyKeyInput('1234', { type: 'insert', text: '56' }, { mode: 'qwerty', maxLength: 5 })).toBe('12345');
  });

  it('normalizes decimal input and blocks non-digits in numeric/decimal modes', () => {
    expect(applyKeyInput('', { type: 'insert', text: '.' }, { mode: 'decimal' })).toBe('0.');
    expect(applyKeyInput('12.5', { type: 'insert', text: '.' }, { mode: 'decimal' })).toBe('12.5');
    expect(applyKeyInput('12', { type: 'insert', text: 'a' }, { mode: 'decimal' })).toBe('12');
    expect(applyKeyInput('12', { type: 'insert', text: '.' }, { mode: 'numeric' })).toBe('12');
    expect(applyKeyInput('12', { type: 'insert', text: '3' }, { mode: 'numeric', maxLength: 6 })).toBe('123');
  });

  it('exposes complete layout tables for QWERTY, symbols, email chips, and keypads', () => {
    expect(QWERTY_ROWS).toHaveLength(3);
    expect(SYMBOL_ROWS).toHaveLength(3);
    expect(NUMERIC_KEYPAD_ROWS).toHaveLength(4);
    expect(DECIMAL_KEYPAD_ROWS).toHaveLength(4);
    expect(EMAIL_QUICK_CHIPS).toContain('@');
    expect(EMAIL_QUICK_CHIPS).toContain('.com');
  });
});

describe('detectTouchKeyboardOverride', () => {
  const originalOs = Platform.OS;

  afterEach(() => {
    Object.defineProperty(Platform, 'OS', { value: originalOs, configurable: true });
  });

  it('enables override on Android and iOS', () => {
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    expect(detectTouchKeyboardOverride()).toBe(true);

    Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
    expect(detectTouchKeyboardOverride()).toBe(true);
  });

  it('checks coarse pointer media query on web', () => {
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
    const prevWindow = global.window;
    (global as unknown as { window: unknown }).window = {
      matchMedia: (q: string) => ({ matches: q === '(pointer: coarse)' }),
    };
    expect(detectTouchKeyboardOverride()).toBe(true);

    (global as unknown as { window: unknown }).window = {
      matchMedia: () => ({ matches: false }),
    };
    expect(detectTouchKeyboardOverride()).toBe(false);
    (global as unknown as { window: unknown }).window = prevWindow;
  });
});
