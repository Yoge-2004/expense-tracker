/**
 * @file desktopUiFixes.test.ts
 * @description Regression tests for hardware keyboard shortcut matching and Android native key bridge.
 */

import { matchShortcutBinding, type KeyboardShortcutBinding } from '../hooks/desktop/useKeyboardShortcuts';

describe('matchShortcutBinding', () => {
  const onSearch = jest.fn();
  const onShortcuts = jest.fn();
  const onSegment1 = jest.fn();
  const bindings: KeyboardShortcutBinding[] = [
    { key: '1', alt: true, handler: jest.fn() },
    { key: 'n', alt: true, handler: jest.fn() },
    { key: 'k', mod: true, handler: jest.fn() },
    { key: '/', shift: false, handler: onSearch },
    { key: '?', handler: onShortcuts },
    { key: '/', shift: true, handler: onShortcuts },
    { key: '1', handler: onSegment1 },
    { key: 'Escape', handler: jest.fn() },
  ];

  it('matches Alt+1 and Alt+N outside inputs', () => {
    const m1 = matchShortcutBinding(
      { key: '1', altKey: true, ctrlKey: false, metaKey: false, shiftKey: false, inInput: false },
      bindings
    );
    expect(m1?.key).toBe('1');
    expect(m1?.alt).toBe(true);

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

  it('routes ? and Shift+/ to shortcuts modal and never to plain / search', () => {
    const qMark = matchShortcutBinding(
      { key: '?', altKey: false, ctrlKey: false, metaKey: false, shiftKey: true, inInput: false },
      bindings
    );
    expect(qMark?.handler).toBe(onShortcuts);

    const shiftSlash = matchShortcutBinding(
      { key: '/', altKey: false, ctrlKey: false, metaKey: false, shiftKey: true, inInput: false },
      bindings
    );
    expect(shiftSlash?.handler).toBe(onShortcuts);

    const plainSlash = matchShortcutBinding(
      { key: '/', altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, inInput: false },
      bindings
    );
    expect(plainSlash?.handler).toBe(onSearch);
  });

  it('prevents unshifted single-key bindings from firing when Shift is held', () => {
    const shiftedDigit = matchShortcutBinding(
      { key: '1', altKey: false, ctrlKey: false, metaKey: false, shiftKey: true, inInput: false },
      [{ key: '1', handler: onSegment1 }]
    );
    expect(shiftedDigit).toBeNull();

    const shiftedSlashAgainstUnshifted = matchShortcutBinding(
      { key: '/', altKey: false, ctrlKey: false, metaKey: false, shiftKey: true, inInput: false },
      [{ key: '/', handler: onSearch }]
    );
    expect(shiftedSlashAgainstUnshifted).toBeNull();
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
