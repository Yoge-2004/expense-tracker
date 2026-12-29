/**
 * @file lastSixLines.test.ts
 * @description Targeted unit tests covering the final 6 uncovered lines across the mobile Jest suite:
 * - services/api/secureStorage.ts:173 (readSavedTheme secure fallback catch)
 * - services/notifications/alerts/notificationDailyPlan.ts:92 (ensureNotificationChannelsWithDeps sync throw catch)
 * - services/notifications/alerts/notifications.ts:104 (missing expo-notifications runtime log)
 * - services/notifications/debit/notificationDebitPipeline.ts:206 (processIncomingFinancialMessage debit branch)
 * - services/palette/paletteQuantizer.ts:127 (quantizePixels empty rawClusters defensive fallback)
 * - utils/markdown/blockParser.ts:117,167,230-232 (table boundary, alert-only line, paragraph before setext heading)
 */

import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { readSavedTheme } from '../services/api/secureStorage';
import { ensureNotificationChannelsWithDeps } from '../services/notifications/alerts/notificationDailyPlan';
import { createDebitPipelineController } from '../services/notifications/debit/notificationDebitPipeline';
import { quantizePixels } from '../services/palette/paletteQuantizer';
import { PRESET_BACKGROUNDS } from '../services/palette/palettePresets';
import { parseMarkdownBlocks } from '../utils/markdown/blockParser';

jest.mock('react-native', () => ({
  Platform: { OS: 'android' },
}));

jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
}));

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(),
    setItem: jest.fn(),
    removeItem: jest.fn(),
  },
}));

jest.mock('../services/api', () => ({
  apiRequest: jest.fn().mockResolvedValue({ id: 1 }),
  getSession: jest.fn().mockResolvedValue({ userId: 'user-1', token: 'tok' }),
  invalidateApiCache: jest.fn(),
}));

describe('Final 6 mobile uncovered lines', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('logs debug failure when secure theme fallback throws in readSavedTheme', async () => {
    (AsyncStorage.getItem as jest.Mock).mockResolvedValueOnce(null);
    (SecureStore.getItemAsync as jest.Mock).mockRejectedValueOnce(new Error('secure-store down'));
    jest.spyOn(console, 'warn').mockImplementationOnce(() => {
      throw new Error('warn-sink-error');
    });
    const debugSpy = jest.spyOn(console, 'debug').mockImplementation(() => {});

    const result = await readSavedTheme();

    expect(result).toBeNull();
    expect(debugSpy).toHaveBeenCalledWith(
      '[API] Secure theme read failed:',
      expect.any(Error)
    );
  });

  it('catches synchronous channel registration failure in ensureNotificationChannelsWithDeps', async () => {
    const logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
    const fakeNotifications = {
      AndroidImportance: { DEFAULT: 3, HIGH: 4, MAX: 5 },
      setNotificationChannelAsync: jest.fn(() => {
        throw new Error('sync channel error');
      }),
    };

    await ensureNotificationChannelsWithDeps(false, fakeNotifications as never);

    expect(logSpy).toHaveBeenCalledWith(
      '[Notifications] Channel initialization failed:',
      expect.any(Error)
    );
  });

  it('logs fallback message when expo-notifications module fails to load', () => {
    const logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});

    jest.isolateModules(() => {
      jest.doMock('expo-constants', () => ({
        __esModule: true,
        default: { appOwnership: 'standalone', executionEnvironment: 'standalone' },
        ExecutionEnvironment: { StoreClient: 'storeClient', Standalone: 'standalone' },
      }));
      jest.doMock('../services/appUpdate', () => ({}));
      jest.doMock('../modules/notification-capture', () => ({
        __esModule: true,
        default: null,
      }));
      jest.doMock('expo-notifications', () => {
        throw new Error('Module not found');
      });
      require('../services/notifications/alerts/notifications');
    });

    expect(logSpy).toHaveBeenCalledWith(
      '[Notifications] Module not available in this runtime.'
    );
  });

  it('routes non-credit messages to debit flow in processIncomingFinancialMessage', async () => {
    const getInstantDebitAlertsEnabled = jest.fn().mockResolvedValue(false);
    const controller = createDebitPipelineController({
      isExpoGo: false,
      Notifications: null,
      getInstantDebitAlertsEnabled,
      resolveNotificationSound: jest.fn().mockResolvedValue('default'),
      getRecordedTransactions: jest.fn().mockResolvedValue([]),
      saveRecordedTransaction: jest.fn().mockResolvedValue(undefined),
      notifySalaryCredit: jest.fn().mockResolvedValue(undefined),
    });

    const result = await controller.processIncomingFinancialMessage(
      'Paid Rs 250 to Swiggy via UPI',
      'user-1',
      { suppressNotification: true }
    );

    expect(getInstantDebitAlertsEnabled).toHaveBeenCalled();
    expect(result).toBeNull();
  });

  it('falls back to preset palette when rawClusters filter returns empty', () => {
    const pixels = new Uint8Array([120, 80, 160, 255, 120, 80, 160, 255]);
    const filterSpy = jest.spyOn(Array.prototype, 'filter').mockReturnValueOnce([]);
    try {
      const light = quantizePixels(pixels, true);
      expect(light).toEqual(PRESET_BACKGROUNDS[0].lightPalette);
    } finally {
      filterSpy.mockRestore();
    }

    const filterSpyDark = jest.spyOn(Array.prototype, 'filter').mockReturnValueOnce([]);
    try {
      const dark = quantizePixels(pixels, false);
      expect(dark).toEqual(PRESET_BACKGROUNDS[0].darkPalette);
    } finally {
      filterSpyDark.mockRestore();
    }
  });

  it('covers table boundary, alert-only header line, and paragraph before setext heading', () => {
    const md = [
      '| Col A | Col B |',
      '| --- | --- |',
      '| 1 | 2 |',
      '# Heading | With Pipe',
      '',
      '> [!NOTE]',
      '> Alert body line',
      '',
      'First line of paragraph',
      'Second line of paragraph',
      'Setext Heading',
      '===',
    ].join('\n');

    const blocks = parseMarkdownBlocks(md);

    expect(blocks.some((b) => b.type === 'table')).toBe(true);
    expect(
      blocks.some(
        (b) => b.type === 'blockquote' && b.alertType?.toUpperCase() === 'NOTE' && b.text === 'Alert body line'
      )
    ).toBe(true);
    expect(blocks.some((b) => b.type === 'paragraph' && b.text.includes('Second line of paragraph'))).toBe(true);
    expect(blocks.some((b) => b.type === 'heading' && b.text === 'Setext Heading' && b.level === 1)).toBe(true);
  });
});
