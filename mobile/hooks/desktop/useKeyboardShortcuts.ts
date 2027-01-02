/**
 * @file useKeyboardShortcuts.ts
 * @description Cross-platform hardware keyboard shortcut registration (Web `keydown` +
 * Android native `PointerCursorModule` `onHardwareKeyDown`) and mouse side-button navigation.
 */

import { useEffect } from 'react';
import { Platform } from 'react-native';

export interface KeyboardShortcutBinding {
  /** Case-insensitive key (e.g. '1', 'n', '?', 'Escape', 'Enter', 'ArrowLeft'). */
  key: string;
  alt?: boolean;
  ctrl?: boolean;
  meta?: boolean;
  /** Matches Ctrl on Linux/Windows/Android/Googlebook OS or Cmd (Meta) on macOS. */
  mod?: boolean;
  shift?: boolean;
  /** Allow firing even when a text input is focused (default: false; always true for Escape). */
  allowInInput?: boolean;
  handler: () => void;
}

export interface ShortcutKeyPayload {
  key: string;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  inInput: boolean;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!target || typeof HTMLElement === 'undefined') return false;
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

/** Pure matcher shared by Web `keydown` and Android native `onHardwareKeyDown` listeners. */
export function matchShortcutBinding(
  payload: ShortcutKeyPayload,
  bindings: KeyboardShortcutBinding[]
): KeyboardShortcutBinding | null {
  for (const binding of bindings) {
    if (payload.inInput && !binding.allowInInput && binding.key !== 'Escape') continue;
    if (payload.key.toLowerCase() !== binding.key.toLowerCase()) continue;
    if (Boolean(binding.alt) !== payload.altKey) continue;
    if (binding.mod) {
      if (!(payload.ctrlKey || payload.metaKey)) continue;
    } else {
      if (Boolean(binding.ctrl) !== payload.ctrlKey) continue;
      if (Boolean(binding.meta) !== payload.metaKey) continue;
    }
    if (binding.shift !== undefined) {
      if (binding.shift !== payload.shiftKey) continue;
    } else if (binding.key.length === 1 && binding.key !== '?' && payload.shiftKey) {
      // Unshifted single-character bindings (e.g. '/', '1'-'5', 'r') must not steal Shift+key combos.
      continue;
    }
    return binding;
  }
  return null;
}

/**
 * Registers global hardware keyboard shortcuts on Web and Android (ChromeOS / Desktop / BT keyboards).
 * Automatically ignores shortcuts while typing inside inputs unless `allowInInput` is set.
 */
export function useKeyboardShortcuts(
  bindings: KeyboardShortcutBinding[],
  enabled = true
): void {
  useEffect(() => {
    if (!enabled) return;
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const onKeyDown = (event: KeyboardEvent) => {
        const matched = matchShortcutBinding(
          {
            key: event.key,
            altKey: event.altKey,
            ctrlKey: event.ctrlKey,
            metaKey: event.metaKey,
            shiftKey: event.shiftKey,
            inInput: isEditableTarget(event.target),
          },
          bindings
        );
        if (matched) {
          event.preventDefault();
          matched.handler();
        }
      };
      window.addEventListener('keydown', onKeyDown);
      return () => window.removeEventListener('keydown', onKeyDown);
    }
    if (Platform.OS === 'android') {
      try {
        const mod = require('../../modules/pointer-cursor') as {
          subscribeNativeHardwareKeyDown?: (cb: (e: ShortcutKeyPayload) => void) => () => void;
        };
        if (typeof mod?.subscribeNativeHardwareKeyDown === 'function') {
          return mod.subscribeNativeHardwareKeyDown((payload) => {
            const matched = matchShortcutBinding(payload, bindings);
            matched?.handler();
          });
        }
      } catch {
        // Non-fatal in Expo Go / Jest.
      }
    }
  }, [bindings, enabled]);
}

/** Maps mouse thumb Back (button 3) and Forward (button 4) side buttons to app navigation callbacks. */
export function useMouseSideButtons(handlers: {
  onBack?: () => void;
  onForward?: () => void;
}): void {
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onMouseUp = (event: MouseEvent) => {
      if (event.button === 3 && handlers.onBack) {
        event.preventDefault();
        handlers.onBack();
      } else if (event.button === 4 && handlers.onForward) {
        event.preventDefault();
        handlers.onForward();
      }
    };
    window.addEventListener('mouseup', onMouseUp);
    return () => window.removeEventListener('mouseup', onMouseUp);
  }, [handlers.onBack, handlers.onForward]);
}
