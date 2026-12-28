/**
 * @file notificationDate.test.ts
 * @description Unit tests for UTC-normalized notification date parsing and relative time labels.
 */

import { formatNotificationTime, parseNotificationDate } from '../utils/reminders/notificationDate';

describe('parseNotificationDate', () => {
  it('normalizes naive ISO strings to UTC and handles Date, number, and empty values', () => {
    expect(Number.isNaN(parseNotificationDate(null).getTime())).toBe(true);
    expect(parseNotificationDate('2026-12-27T10:00:00').toISOString()).toBe('2026-12-27T10:00:00.000Z');
    const d = new Date('2026-12-27T08:00:00Z');
    expect(parseNotificationDate(d)).toBe(d);
    expect(parseNotificationDate(d.getTime()).getTime()).toBe(d.getTime());
  });
});

describe('formatNotificationTime', () => {
  it('formats just now, minutes, hours, yesterday, and older dates', () => {
    const now = new Date('2026-12-27T12:00:00Z').getTime();
    const spy = jest.spyOn(Date, 'now').mockReturnValue(now);

    expect(formatNotificationTime(null)).toBe('');
    expect(formatNotificationTime(now - 10_000)).toContain('just now');
    expect(formatNotificationTime(now - 5 * 60_000)).toContain('5m ago');
    expect(formatNotificationTime(now - 3 * 3600_000)).toContain('3h ago');
    expect(formatNotificationTime(now - 24 * 3600_000)).toContain('yesterday');
    expect(formatNotificationTime(now - 5 * 24 * 3600_000)).toContain('·');

    spy.mockRestore();
  });
});
