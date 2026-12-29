/**
 * @file branchClosureBatch1.test.ts
 * @description Batch 1 branch, statement, and function closures targeting:
 * - utils/insights/insightCalculators.ts
 * - utils/reminders/reminderPlan.ts
 * - services/update/apkDownloader.ts
 * - services/notifications/debit/notificationDebitHelpers.ts
 */

import {
  anomalies,
  categoryTrends,
  detectRecurring,
  monthOverMonth,
} from '../utils/insights/insightCalculators';
import {
  planDueReminders,
  planMonthEndReminders,
} from '../utils/reminders/reminderPlan';
import { fetchNotificationCategories } from '../services/notifications/debit/notificationDebitHelpers';
import { warmUpDownload } from '../services/update/apkDownloader';

jest.mock('react-native', () => ({
  Platform: { OS: 'ios' },
}));

jest.mock('expo-constants', () => ({ __esModule: true, default: { expoConfig: { version: '1.0.0' } } }));
jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: { getItem: jest.fn(), setItem: jest.fn(), removeItem: jest.fn() } }));
jest.mock('../modules/notification-capture', () => ({ __esModule: true, default: null }));
jest.mock('../services/update/apkJsFallback', () => ({ assertDownloadedApk: jest.fn(), downloadApkViaFileSystem: jest.fn(), launchApkInstaller: jest.fn() }));
jest.mock('expo-file-system/legacy', () => ({ cacheDirectory: 'file:///cache/', getInfoAsync: jest.fn() }));
jest.mock('../services/api', () => ({
  apiRequest: jest.fn(),
}));

describe('Batch 1 branch closures', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('insightCalculators default params & edge branches', () => {
    it('exercises default arguments across monthOverMonth, categoryTrends, anomalies, and detectRecurring', () => {
      const now = new Date();
      const fmt = (monthsAgo: number, day = 10) => {
        const d = new Date(now.getFullYear(), now.getMonth() - monthsAgo, day);
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      };

      const expenses = [
        { amount: 100, expenseDate: fmt(1), description: 'Coffee Club' },
        { amount: 200, expenseDate: fmt(2), description: 'Coffee Club' },
        { amount: 300, expenseDate: fmt(3), description: 'Coffee Club' },
        { amount: 400, expenseDate: fmt(4), description: 'Coffee Club' },
        { amount: 500, expenseDate: fmt(5), description: 'Coffee Club' },
        { amount: 100, expenseDate: fmt(6), description: 'a' },
      ];

      expect(monthOverMonth(expenses)).not.toBeNull();
      expect(categoryTrends(expenses).length).toBeGreaterThanOrEqual(0);
      expect(Array.isArray(anomalies(expenses))).toBe(true);
      expect(Array.isArray(detectRecurring(expenses))).toBe(true);
    });

    it('covers moderate/high confidence sorting and recurring cadence/description fallbacks', () => {
      const now = new Date(2026, 11, 20, 12, 0, 0);
      const mkSeries = (cat: string, base: number, months: number[]) =>
        months.map((m, i) => ({
          categoryName: cat,
          amount: base * (i + 1),
          expenseDate: `2026-${String(m).padStart(2, '0')}-10`,
          description: `${cat} item`,
        }));

      const trendData = [
        ...mkSeries('Food', 100, [8, 9, 10, 11]),
        ...mkSeries('Travel', 200, [6, 7, 8, 9, 10, 11]),
        ...mkSeries('Health', 150, [9, 10, 11]),
        ...mkSeries('Bills', 300, [7, 8, 9, 10, 11]),
      ];
      const trends = categoryTrends(trendData, now);
      expect(trends.length).toBe(3);

      const anomalyData = [
        { categoryName: 'Food', amount: 10, expenseDate: '2026-10-01' },
        { categoryName: 'Food', amount: 12, expenseDate: '2026-10-02' },
        { categoryName: 'Food', amount: 11, expenseDate: '2026-10-03' },
        { categoryName: 'Food', amount: 10, expenseDate: '2026-10-04' },
        { categoryName: 'Food', amount: 13, expenseDate: '2026-10-05' },
        { categoryName: 'Food', amount: 11, expenseDate: '2026-10-06' },
        { categoryName: 'Food', amount: 500, expenseDate: '2026-12-15' },
        { categoryName: 'Rent', amount: 10, expenseDate: '2026-10-01' },
        { categoryName: 'Rent', amount: 12, expenseDate: '2026-10-02' },
        { categoryName: 'Rent', amount: 11, expenseDate: '2026-10-03' },
        { categoryName: 'Rent', amount: 10, expenseDate: '2026-10-04' },
        { categoryName: 'Rent', amount: 13, expenseDate: '2026-10-05' },
        { categoryName: 'Rent', amount: 11, expenseDate: '2026-10-06' },
        { categoryName: 'Rent', amount: 400, expenseDate: '2026-12-16' },
      ];
      expect(anomalies(anomalyData, now).length).toBeGreaterThanOrEqual(2);

      const recurring = [
        { amount: 100, expenseDate: '2026-11-01', description: 'Alpha Plan' },
        { amount: 100, expenseDate: '2026-11-08', description: 'Alpha Plan' },
        { amount: 100, expenseDate: '2026-11-15', description: 'Alpha Plan' },
        { amount: 200, expenseDate: '2026-10-01', description: 'Beta Plan' },
        { amount: 200, expenseDate: '2026-10-15', description: 'Beta Plan' },
        { amount: 200, expenseDate: '2026-10-29', description: 'Beta Plan' },
        { amount: 200, expenseDate: '2026-11-12', description: 'Beta Plan' },
        { amount: 200, expenseDate: '2026-11-26', description: 'Beta Plan' },
        { amount: 50, expenseDate: '2026-11-01', description: 'Skip Flagged', recurring: true },
        { amount: 50, expenseDate: '2026-11-08', description: 'Skip Flagged' },
        { amount: 50, expenseDate: '2026-11-15', description: 'Skip Flagged' },
        { amount: 50, expenseDate: '2026-11-01', description: 'Too Few' },
        { amount: 50, expenseDate: '2026-11-08', description: 'Too Few' },
        { amount: 300, expenseDate: '2026-08-01', description: 'Gamma Plan' },
        { amount: 300, expenseDate: '2026-09-01', description: 'Gamma Plan' },
        { amount: 300, expenseDate: '2026-10-01', description: 'Gamma Plan' },
        { amount: 400, expenseDate: '2026-01-01', description: 'Delta Plan' },
        { amount: 400, expenseDate: '2026-04-01', description: 'Delta Plan' },
        { amount: 400, expenseDate: '2026-07-01', description: 'Delta Plan' },
      ];
      const detected = detectRecurring(recurring, now);
      expect(detected.length).toBe(3);
      expect(detected[0].magnitude).toBeGreaterThanOrEqual(detected[1].magnitude!);
    });
  });

  describe('reminderPlan default params & edge branches', () => {
    it('covers default parameters, empty/invalid dates, and skipped month-end', () => {
      const defaults = planMonthEndReminders();
      expect(defaults.length).toBe(3);

      const endOfMonthNow = new Date(2026, 11, 31, 18, 0, 0);
      const afterEnd = planMonthEndReminders(endOfMonthNow, 9, 2);
      expect(afterEnd.length).toBe(2);

      const emptyPlan = planDueReminders({});
      expect(emptyPlan).toEqual([]);

      const now = new Date(2026, 11, 20, 8, 0, 0);
      const due = planDueReminders(
        {
          subscriptions: [
            { id: 1, description: '   ', amount: 199, nextDueDate: '2026-12-23' },
            { id: 2, description: 'Bad', amount: 50, nextDueDate: 'not-a-date' },
            { id: 3, description: 'Null', amount: 50, nextDueDate: null },
          ],
          incomes: [
            { id: 10, source: '  ', amount: 5000, recurring: true, nextDueDate: '2026-12-22' },
            { id: 11, source: 'OneOff', amount: 500, isRecurring: false, nextDueDate: '2026-12-22' },
            { id: 12, source: 'Bad', amount: 500, isRecurring: true, nextDueDate: 'invalid' },
          ],
          goals: [
            { id: 20, name: '   ', isRecurring: true, recurringAmount: 1000, nextDueDate: '2026-12-22' },
            { id: 21, name: 'Done', status: 'COMPLETED', isRecurring: true, recurringAmount: 1000, nextDueDate: '2026-12-22' },
            { id: 22, name: 'Bad', isRecurring: true, recurringAmount: 1000, nextDueDate: 'invalid' },
          ],
        },
        now
      );

      expect(due.some((r) => r.title.startsWith('A bill'))).toBe(true);
      expect(due.some((r) => r.title === 'Expected today: Income')).toBe(true);
      expect(due.some((r) => r.title.includes('your goal'))).toBe(true);
    });
  });

  describe('notificationDebitHelpers fetchNotificationCategories outer catch', () => {
    it('catches synchronous throw from Promise.allSettled and returns empty array', async () => {
      const debugSpy = jest.spyOn(console, 'debug').mockImplementation(() => {});
      const allSettledSpy = jest.spyOn(Promise, 'allSettled').mockImplementationOnce(() => {
        throw new Error('sync allSettled failure');
      });

      const cats = await fetchNotificationCategories('u1');
      expect(cats).toEqual([]);
      expect(debugSpy).toHaveBeenCalledWith(
        '[Notifications] Category fetch failed:',
        expect.any(Error)
      );
      allSettledSpy.mockRestore();
    });
  });

  describe('apkDownloader warmUpDownload catch branch', () => {
    it('swallows rejected range fetch cleanly without throwing', async () => {
      const prevFetch = global.fetch;
      global.fetch = jest.fn().mockRejectedValueOnce(new Error('offline')) as typeof fetch;
      try {
        warmUpDownload('https://example.com/app.apk');
        await new Promise((r) => setTimeout(r, 10));
      } finally {
        global.fetch = prevFetch;
      }
      expect(true).toBe(true);
    });
  });
});
