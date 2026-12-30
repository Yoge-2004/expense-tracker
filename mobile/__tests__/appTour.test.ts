/**
 * @file appTour.test.ts
 * @description Unit tests for per-user app tour storage and step definitions.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  APP_TOUR_STORAGE_PREFIX,
  getAppTourStorageKey,
  hasSeenAppTour,
  markAppTourSeen,
  resetAppTour,
} from '../services/onboarding/appTourStorage';
import { APP_TOUR_STEPS } from '../components/onboarding/appTourSteps';

jest.mock('@react-native-async-storage/async-storage', () => {
  const store = new Map<string, string>();
  return {
    __esModule: true,
    default: {
      getItem: jest.fn(async (key: string) => (store.has(key) ? store.get(key)! : null)),
      setItem: jest.fn(async (key: string, value: string) => {
        store.set(key, value);
      }),
      removeItem: jest.fn(async (key: string) => {
        store.delete(key);
      }),
      clear: jest.fn(async () => {
        store.clear();
      }),
    },
  };
});

describe('appTourStorage', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    await AsyncStorage.clear();
  });

  it('builds a per-user storage key with trimmed userId', () => {
    expect(getAppTourStorageKey(' 42 ')).toBe(`${APP_TOUR_STORAGE_PREFIX}42`);
    expect(getAppTourStorageKey(7)).toBe(`${APP_TOUR_STORAGE_PREFIX}7`);
  });

  it('returns false for a new user until marked seen', async () => {
    expect(await hasSeenAppTour('user-1')).toBe(false);
    await markAppTourSeen('user-1');
    expect(await hasSeenAppTour('user-1')).toBe(true);
  });

  it('isolates tour completion state per user', async () => {
    await markAppTourSeen('user-a');
    expect(await hasSeenAppTour('user-a')).toBe(true);
    expect(await hasSeenAppTour('user-b')).toBe(false);
  });

  it('resets tour completion state for a specific user', async () => {
    await markAppTourSeen('user-1');
    await resetAppTour('user-1');
    expect(await hasSeenAppTour('user-1')).toBe(false);
  });

  it('treats missing or blank userId as already seen to avoid anonymous popups', async () => {
    expect(await hasSeenAppTour(null)).toBe(true);
    expect(await hasSeenAppTour(undefined)).toBe(true);
    expect(await hasSeenAppTour('   ')).toBe(true);
  });

  it('fails safe when AsyncStorage throws', async () => {
    (AsyncStorage.getItem as jest.Mock).mockRejectedValueOnce(new Error('disk error'));
    expect(await hasSeenAppTour('user-err')).toBe(true);

    (AsyncStorage.setItem as jest.Mock).mockRejectedValueOnce(new Error('disk full'));
    await expect(markAppTourSeen('user-err')).resolves.toBeUndefined();
  });
});

describe('APP_TOUR_STEPS', () => {
  it('defines interactive steps covering Home segments, Add tab, and Profile with live prompts', () => {
    expect(APP_TOUR_STEPS.length).toBeGreaterThanOrEqual(5);
    const ids = new Set(APP_TOUR_STEPS.map((s) => s.id));
    expect(ids.size).toBe(APP_TOUR_STEPS.length);

    const routes = new Set(APP_TOUR_STEPS.map((s) => s.route));
    expect(routes.has('/(tabs)')).toBe(true);
    expect(routes.has('/(tabs)/add-expense')).toBe(true);
    expect(routes.has('/(tabs)/profile')).toBe(true);

    for (const step of APP_TOUR_STEPS) {
      expect(step.title.trim().length).toBeGreaterThan(0);
      expect(step.description.trim().length).toBeGreaterThan(0);
      expect(step.actionPrompt.trim().length).toBeGreaterThan(0);
      expect(step.highlights.length).toBeGreaterThanOrEqual(2);
    }
  });
});
