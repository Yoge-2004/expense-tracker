/**
 * @file branchClosureBatch7.test.ts
 * @description Batch 7 branch, statement, and function closures targeting:
 * - services/notifications/debit/notificationDebitHelpers.ts
 * - services/update/apkDownloader.ts
 * - utils/insights/insightCalculators.ts
 */
var mockState = {
  os: 'android' as 'android' | 'ios',
  listeners: new Map<string, (ev: Record<string, unknown>) => void>(),
};
jest.mock('react-native', () => ({
  Platform: { get OS() { return mockState.os; } },
  Linking: { openURL: jest.fn().mockResolvedValue(undefined) },
}));
jest.mock('expo-constants', () => ({ __esModule: true, default: { expoConfig: { version: '1.4.0' } } }));
jest.mock('expo-file-system/legacy', () => ({
  cacheDirectory: null,
  documentDirectory: 'file:///docs/',
  getInfoAsync: jest.fn(),
}));
jest.mock('../modules/notification-capture', () => ({
  __esModule: true,
  default: {
    warmUpUpdateDownload: jest.fn(),
    isApkDownloadActive: jest.fn(),
    checkExistingApk: jest.fn(),
    startApkDownload: jest.fn(),
    installApk: jest.fn(),
    addListener: jest.fn((name: string, cb: (ev: Record<string, unknown>) => void) => {
      mockState.listeners.set(name, cb);
      return { remove: jest.fn() };
    }),
  },
}));
jest.mock('../services/api', () => ({ apiRequest: jest.fn() }));
jest.mock('../services/update/apkJsFallback', () => ({
  MIN_APK_BYTES: 1_000_000,
  assertDownloadedApk: jest.fn().mockResolvedValue(undefined),
  downloadApkViaFileSystem: jest.fn().mockResolvedValue('file:///docs/expense-tracker-update.apk'),
  launchApkInstaller: jest.fn().mockResolvedValue(undefined),
  openInstallPermissionSettings: jest.fn().mockResolvedValue(undefined),
}));
import * as FileSystem from 'expo-file-system/legacy';
import { Linking } from 'react-native';
import native from '../modules/notification-capture';
import { apiRequest } from '../services/api';
import {
  buildTransactionDescription,
  classifyApiFailure,
  isDebitDuplicate,
  localDateString,
  markDebitProcessed,
  resolveExpenseCategory,
} from '../services/notifications/debit/notificationDebitHelpers';
import {
  addDownloadProgressListener,
  checkExistingCompleteApk,
  downloadAndInstallApk,
  downloadUpdateApk,
  installDownloadedApk,
  isUpdateDownloadActive,
  warmUpDownload,
} from '../services/update/apkDownloader';
import {
  anomalies,
  categoryTrends,
  detectRecurring,
  monthOverMonth,
} from '../utils/insights/insightCalculators';
const mNative = native as unknown as Record<string, jest.Mock>;
const mApi = apiRequest as jest.Mock;
const mGetInfo = FileSystem.getInfoAsync as jest.Mock;
describe('Batch 7 branch closures', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockState.os = 'android';
    mockState.listeners.clear();
  });
  it('covers notificationDebitHelpers description, classify, cache pruning, and category resolution', async () => {
    expect(buildTransactionDescription({ merchant: 'Zomato', direction: 'debit' } as never)).toBe('Zomato');
    expect(buildTransactionDescription({ merchant: 'Employer', direction: 'credit' } as never, null, true)).toBe('Credit from Employer');
    expect(buildTransactionDescription({ direction: 'debit' } as never, 'Food')).toBe('Food');
    expect(buildTransactionDescription({ direction: 'credit' } as never, '', true)).toBe('Bank Credit');
    expect(buildTransactionDescription({ direction: 'debit' } as never, '')).toBe('Bank Debit');
    expect(classifyApiFailure({ status: 401 })).toBe('auth');
    expect(classifyApiFailure({ status: 403 })).toBe('auth');
    expect(classifyApiFailure({ code: 'UNAUTHORIZED' })).toBe('auth');
    expect(classifyApiFailure({ status: 429 })).toBe('server');
    expect(classifyApiFailure({ status: 503 })).toBe('server');
    expect(classifyApiFailure({ code: 'DATABASE_WARMUP' })).toBe('server');
    expect(classifyApiFailure({ status: 0, code: 'TIMEOUT' })).toBe('network');
    expect(classifyApiFailure({ status: 400 })).toBe('client');
    expect(localDateString(1700000000000)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(localDateString(-1)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const nowSpy = jest.spyOn(Date, 'now');
    nowSpy.mockReturnValue(1_000_000);
    const tx = { direction: 'debit', amount: 50, currency: 'INR', merchant: 'Cafe' } as never;
    expect(isDebitDuplicate(tx)).toBe(false);
    markDebitProcessed(tx, 1_000_000);
    expect(isDebitDuplicate(tx, 1_000_100)).toBe(true);
    nowSpy.mockReturnValue(2_000_000);
    expect(isDebitDuplicate(tx)).toBe(false);
    nowSpy.mockRestore();
    const cats = [{ id: 1, name: 'Food & Dining' }, { id: 2, name: 'Other' }, { id: 3, name: 'Travel' }];
    mApi.mockResolvedValueOnce({ category: 'food_dining', confidence: 0.9 });
    expect((await resolveExpenseCategory(tx, 'paid cafe', 'u1', { cachedCategories: cats })).categoryId).toBe(1);
    mApi.mockResolvedValueOnce({ category: 'unknown_xyz', confidence: 0.8 });
    expect((await resolveExpenseCategory({ direction: 'debit', merchant: 'travel' } as never, '', 'u1', { cachedCategories: cats })).categoryId).toBe(3);
    mApi.mockRejectedValueOnce(new Error('ml-down'));
    const fallback = await resolveExpenseCategory({ direction: 'debit', merchant: '' } as never, 'random', 'u1', { cachedCategories: cats });
    expect(fallback.mlFailed).toBe(true);
    expect(fallback.categoryId).toBe(2);
    expect((await resolveExpenseCategory(tx, 'x', 'u1', { cachedCategories: [], skipMlClassify: true })).categoryId).toBeNull();
  });
  it('covers apkDownloader warmUp, active state, existing check, native/JS download, and install paths', async () => {
    warmUpDownload('');
    mNative.warmUpUpdateDownload.mockImplementationOnce(() => { throw new Error('w-err'); });
    global.fetch = jest.fn().mockRejectedValueOnce(new Error('net')) as never;
    warmUpDownload('https://github.com/Yoge-2004/expense-tracker/releases/download/v1/app.apk');
    mNative.isApkDownloadActive.mockReturnValueOnce(true);
    expect(isUpdateDownloadActive()).toBe(true);
    mNative.isApkDownloadActive.mockImplementationOnce(() => { throw new Error('a-err'); });
    expect(isUpdateDownloadActive()).toBe(false);
    mNative.checkExistingApk.mockReturnValueOnce('file:///hit.apk');
    expect(await checkExistingCompleteApk(100)).toBe('file:///hit.apk');
    mNative.checkExistingApk.mockImplementationOnce(() => { throw new Error('c-err'); });
    mGetInfo.mockResolvedValueOnce({ exists: true, size: 1_000_000 });
    expect(await checkExistingCompleteApk(1_000_000)).toBe('file:///docs/expense-tracker-update.apk');
    mNative.checkExistingApk.mockReturnValue(null);
    mGetInfo.mockRejectedValueOnce(new Error('fs-err'));
    expect(await checkExistingCompleteApk(1_000_000)).toBeNull();
    await expect(downloadUpdateApk('https://evil.com/a.apk')).rejects.toThrow('untrusted');
    const url = 'https://github.com/Yoge-2004/expense-tracker/releases/download/v2/app.apk';
    mGetInfo.mockResolvedValueOnce({ exists: true, size: 1_000_000 });
    const onP = jest.fn();
    expect(await downloadUpdateApk(url, onP, 1_000_000)).toBe('file:///docs/expense-tracker-update.apk');
    expect(onP).toHaveBeenCalledWith(expect.objectContaining({ percent: 100, stage: 'ready' }));
    mGetInfo.mockResolvedValue({ exists: false });
    const unsub = addDownloadProgressListener(onP);
    mNative.startApkDownload.mockImplementationOnce(() => {
      mockState.listeners.get('onUpdateDownloadProgress')?.({ downloadedBytes: 50, totalBytes: 100, percent: 50, bytesPerSecond: 10, etaSeconds: 5, stage: 'dl' });
      mockState.listeners.get('onUpdateDownloadComplete')?.({ fileUri: 'file:///done.apk' });
    });
    expect(await downloadUpdateApk(url, undefined, 100)).toBe('file:///done.apk');
    unsub();
    mNative.startApkDownload.mockImplementationOnce(() => {
      mockState.listeners.get('onUpdateDownloadError')?.({ message: 'failed-dl' });
    });
    await expect(downloadUpdateApk(url, undefined, 100)).rejects.toThrow('failed-dl');
    mNative.startApkDownload.mockImplementationOnce(() => { throw new Error('start-err'); });
    await expect(downloadUpdateApk(url, undefined, 100)).rejects.toThrow('start-err');
    mNative.installApk.mockReturnValueOnce('permission_required');
    await expect(installDownloadedApk('file:///a.apk', 100)).rejects.toThrow('Allow from this source');
    mNative.installApk.mockReturnValueOnce('launched');
    expect(await installDownloadedApk('file:///a.apk', 100)).toBe('launched');
    mockState.os = 'ios';
    expect(await downloadAndInstallApk(url, undefined, 100)).toBe('file:///docs/expense-tracker-update.apk');
    expect(Linking.openURL).toHaveBeenCalledWith(url);
  });
  it('covers insightCalculators edge branches across monthOverMonth, trends, anomalies, and recurring', () => {
    const now = new Date(2026, 6, 15);
    expect(monthOverMonth([], now)).toBeNull();
    expect(monthOverMonth([
      { amount: 0, expenseDate: '2026-05-10' },
      { amount: 0, expenseDate: '2026-06-10' },
    ], now)).toBeNull();
    const mom2 = monthOverMonth([
      { amount: 100, expenseDate: '2026-05-10' },
      { amount: 100, expenseDate: '2026-06-10' },
      { amount: 50, expenseDate: '2026-07-05' },
    ], now);
    expect(mom2?.confidence).toBe('moderate');
    expect(categoryTrends([{ categoryName: 'Food', amount: 100, expenseDate: '2026-06-01' }], now)).toEqual([]);
    expect(categoryTrends([
      { categoryName: 'Flat', amount: 0, expenseDate: '2026-04-01' },
      { categoryName: 'Flat', amount: 0, expenseDate: '2026-05-01' },
      { categoryName: 'Flat', amount: 0, expenseDate: '2026-06-01' },
    ], now)).toEqual([]);
    expect(categoryTrends([
      { categoryName: 'Stable', amount: 100, expenseDate: '2026-04-01' },
      { categoryName: 'Stable', amount: 101, expenseDate: '2026-05-01' },
      { categoryName: 'Stable', amount: 100, expenseDate: '2026-06-01' },
    ], now)).toEqual([]);
    expect(anomalies([
      { categoryName: 'A', amount: 10, expenseDate: '2026-07-01' },
      { categoryName: 'A', amount: 10, expenseDate: '2026-07-02' },
      { categoryName: 'A', amount: 10, expenseDate: '2026-07-03' },
      { categoryName: 'A', amount: 10, expenseDate: '2026-07-04' },
      { categoryName: 'A', amount: 10, expenseDate: '2026-07-05' },
      { categoryName: 'A', amount: 10, expenseDate: '2026-07-06' },
    ], now)).toEqual([]);
    expect(detectRecurring([
      { description: 'ab', amount: 10, expenseDate: '2026-06-01' },
      { description: 'bad', amount: 10, expenseDate: 'bad' },
      { description: 'bad', amount: 10, expenseDate: 'bad2' },
      { description: 'bad', amount: 10, expenseDate: 'bad3' },
      { description: 'fast', amount: 10, expenseDate: '2026-06-01' },
      { description: 'fast', amount: 10, expenseDate: '2026-06-02' },
      { description: 'fast', amount: 10, expenseDate: '2026-06-03' },
      { description: 'erratic', amount: 10, expenseDate: '2026-01-01' },
      { description: 'erratic', amount: 10, expenseDate: '2026-01-10' },
      { description: 'erratic', amount: 10, expenseDate: '2026-03-01' },
    ], now)).toEqual([]);
  });
});
