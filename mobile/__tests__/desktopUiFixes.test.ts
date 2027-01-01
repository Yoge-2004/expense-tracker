/**
 * @file desktopUiFixes.test.ts
 * @description Regression tests for hardware keyboard shortcut matching and Android native key bridge.
 */

import { matchShortcutBinding, type KeyboardShortcutBinding } from '../hooks/desktop/useKeyboardShortcuts';

describe('matchShortcutBinding', () => {
  const bindings: KeyboardShortcutBinding[] = [
    { key: '1', alt: true, handler: jest.fn() },
    { key: 'n', alt: true, handler: jest.fn() },
    { key: 'k', mod: true, handler: jest.fn() },
    { key: '?', handler: jest.fn() },
    { key: 'Escape', handler: jest.fn() },
  ];

  it('matches Alt+1 and Alt+N outside inputs', () => {
    const m1 = matchShortcutBinding(
      { key: '1', altKey: true, ctrlKey: false, metaKey: false, shiftKey: false, inInput: false },
      bindings
    );
    expect(m1?.key).toBe('1');

    const m2 = matchShortcutBinding(
      { key: 'N', altKey: true, ctrlKey: false, metaKey: false, shiftKey: false, inInput: false },
      bindings
    );
    expect(m2?.key).toBe('n');
  });

  it('matches Ctrl+K / Meta+K via mod modifier', () => {
    const mCtrl = matchShortcutBinding(
      { key: 'k', altKey: false, ctrlKey: true, metaKey: false, shiftKey: false, inInput: false },
      bindings
    );
    expect(mCtrl?.key).toBe('k');

    const mMeta = matchShortcutBinding(
      { key: 'k', altKey: false, ctrlKey: false, metaKey: true, shiftKey: false, inInput: false },
      bindings
    );
    expect(mMeta?.key).toBe('k');
  });

  it('blocks non-Escape shortcuts while focused inside a text input, but allows Escape', () => {
    const blocked = matchShortcutBinding(
      { key: '?', altKey: false, ctrlKey: false, metaKey: false, shiftKey: true, inInput: true },
      bindings
    );
    expect(blocked).toBeNull();

    const esc = matchShortcutBinding(
      { key: 'Escape', altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, inInput: true },
      bindings
    );
    expect(esc?.key).toBe('Escape');
  });
});
