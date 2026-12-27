/**
 * @file desktopCursorStore.test.ts
 * @description Unit tests for persisted desktop cursor style, custom cursor config,
 * touch tooltip preferences, hydration, and the useCursorPreference hook.
 */

const mockStates: unknown[] = [];
let mockStateIdx = 0;
let mockEffectCleanup: (() => void) | undefined;
const mockEffectCallbacks: (() => void | (() => void))[] = [];

const mockAsyncStorage = {
  multiGet: jest.fn(),
  multiSet: jest.fn(),
  setItem: jest.fn(),
  removeItem: jest.fn(),
};

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: mockAsyncStorage,
}));

jest.mock('react', () => ({
  useState: (initial: unknown) => {
    const mockIdx = mockStateIdx++;
    if (!(mockIdx in mockStates)) mockStates[mockIdx] = initial;
    const mockSetState = (next: unknown) => {
      mockStates[mockIdx] =
        typeof next === 'function'
          ? (next as (...mockArgs: unknown[]) => unknown)(mockStates[mockIdx])
          : next;
    };
    return [mockStates[mockIdx], mockSetState];
  },
  useEffect: (fn: () => void | (() => void)) => {
    mockEffectCallbacks.push(fn);
  },
}));

const flushPromises = () => new Promise((resolve) => setTimeout(resolve, 0));

const loadFreshStore = () => {
  let mod!: typeof import('../hooks/desktop/desktopCursorStore');
  jest.isolateModules(() => {
    mod = require('../hooks/desktop/desktopCursorStore');
  });
  return mod;
};

const sampleCustomCursor = {
  imageUri: 'https://example.com/cursor.png',
  name: 'Spark Pointer',
  size: 28,
  hotspotX: 4,
  hotspotY: 4,
};

beforeEach(() => {
  jest.clearAllMocks();
  mockStates.length = 0;
  mockStateIdx = 0;
  mockEffectCallbacks.length = 0;
  mockEffectCleanup = undefined;
  mockAsyncStorage.multiGet.mockResolvedValue([]);
  mockAsyncStorage.multiSet.mockResolvedValue(undefined);
  mockAsyncStorage.setItem.mockResolvedValue(undefined);
  mockAsyncStorage.removeItem.mockResolvedValue(undefined);
});

describe('desktopCursorStore preferences', () => {
  it('defaults to luxe cursor style and updates preference with persistence', () => {
    const store = loadFreshStore();
    expect(store.CURSOR_STYLE_OPTIONS).toHaveLength(4);
    expect(store.getCurrentCursorStyle()).toBe('luxe');
    expect(store.getCurrentCustomCursor()).toBeNull();

    mockAsyncStorage.setItem.mockRejectedValueOnce(new Error('quota'));
    store.setCursorStylePreference('minimal');
    expect(store.getCurrentCursorStyle()).toBe('minimal');
    expect(mockAsyncStorage.setItem).toHaveBeenCalledWith(
      '@expense_tracker:cursor_style',
      'minimal'
    );
  });

  it('sets and clears custom cursor config appropriately', () => {
    const store = loadFreshStore();

    mockAsyncStorage.multiSet.mockRejectedValueOnce(new Error('err'));
    store.setCustomCursorPreference(sampleCustomCursor);
    expect(store.getCurrentCustomCursor()).toEqual(sampleCustomCursor);
    expect(store.getCurrentCursorStyle()).toBe('custom');

    mockAsyncStorage.setItem.mockRejectedValueOnce(new Error('err'));
    mockAsyncStorage.removeItem.mockRejectedValueOnce(new Error('err'));
    store.setCustomCursorPreference(null);
    expect(store.getCurrentCustomCursor()).toBeNull();
    expect(store.getCurrentCursorStyle()).toBe('luxe');

    store.setCursorStylePreference('high-contrast');
    store.setCustomCursorPreference(null);
    expect(store.getCurrentCursorStyle()).toBe('high-contrast');
  });

  it('persists touch tooltip preference even if storage fails', () => {
    const store = loadFreshStore();
    mockAsyncStorage.setItem.mockRejectedValueOnce(new Error('err'));
    store.setTouchTooltipsPreference(false);
    expect(mockAsyncStorage.setItem).toHaveBeenCalledWith(
      '@expense_tracker:touch_tooltips',
      'false'
    );
  });
});

describe('useCursorPreference hook and hydration', () => {
  it('hydrates stored cursor style, custom cursor, and touch tooltips once', async () => {
    mockAsyncStorage.multiGet.mockResolvedValueOnce([
      ['@expense_tracker:cursor_style', 'custom'],
      ['@expense_tracker:touch_tooltips', 'false'],
      ['@expense_tracker:custom_cursor', JSON.stringify(sampleCustomCursor)],
    ]);
    const store = loadFreshStore();

    mockStateIdx = 0;
    store.useCursorPreference();
    mockEffectCleanup = mockEffectCallbacks[0]?.() || undefined;

    await flushPromises();

    mockStateIdx = 0;
    const after = store.useCursorPreference();
    expect(after.cursorStyle).toBe('custom');
    expect(after.customCursor).toEqual(sampleCustomCursor);
    expect(after.cursorOption.id).toBe('custom');
    expect(after.cursorOption.label).toBe('Spark Pointer');
    expect(after.touchTooltipsEnabled).toBe(false);
    expect(mockStates[0]).toBe(1);

    mockEffectCallbacks.length = 0;
    store.useCursorPreference();
    mockEffectCallbacks[0]?.();
    expect(mockAsyncStorage.multiGet).toHaveBeenCalledTimes(1);

    mockEffectCleanup?.();
  });

  it('falls back to default name when custom cursor has no name', () => {
    const store = loadFreshStore();
    store.setCustomCursorPreference({ ...sampleCustomCursor, name: '' });
    mockStateIdx = 0;
    const res = store.useCursorPreference();
    expect(res.cursorOption.label).toBe('Custom cursor');
  });

  it('ignores malformed custom JSON and invalid stored cursor styles', async () => {
    mockAsyncStorage.multiGet.mockResolvedValueOnce([
      ['@expense_tracker:cursor_style', 'unknown-style'],
      ['@expense_tracker:touch_tooltips', 'true'],
      ['@expense_tracker:custom_cursor', '{bad-json'],
    ]);
    const store = loadFreshStore();
    mockStateIdx = 0;
    store.useCursorPreference();
    mockEffectCallbacks[0]?.();
    await flushPromises();

    expect(store.getCurrentCursorStyle()).toBe('luxe');
    expect(store.getCurrentCustomCursor()).toBeNull();
  });

  it('handles hydration storage rejection cleanly', async () => {
    mockAsyncStorage.multiGet.mockRejectedValueOnce(new Error('storage offline'));
    const store = loadFreshStore();
    mockStateIdx = 0;
    const res = store.useCursorPreference();
    mockEffectCallbacks[0]?.();
    await flushPromises();
    expect(res.cursorStyle).toBe('luxe');
    expect(res.cursorOption.id).toBe('luxe');
  });
});
