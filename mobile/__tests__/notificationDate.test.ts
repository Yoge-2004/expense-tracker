/**
 * @file notificationDate.test.ts
 * @description Unit tests for `parseNotificationDate` and `formatNotificationTime`
 * covering UTC normalization, numeric/Date inputs, invalid values, and relative time buckets.
 */

import { formatNotificationTime, parseNotificationDate } from '../utils/reminders/notificationDate';

describe('parseNotificationDate', () => {
  it('handles empty, Date, number, naive ISO (UTC), and zoned ISO inputs', () => {
    expect(Number.isNaN(parseNotificationDate(null).getTime())).toBe(true);
    expect(Number.isNaN(parseNotificationDate(undefined).getTime())).toBe(true);
    expect(Number.isNaN(parseNotificationDate('').getTime())).toBe(true);

    const d = new Date('2026-12-01T10:00:00Z');
    expect(parseNotificationDate(d)).toBe(d);
    expect(parseNotificationDate(d.getTime()).getTime()).toBe(d.getTime());
    expect(parseNotificationDate('2026-12-01T10:00:00').toISOString()).toBe('2026-12-01T10:00:00.000Z');
    expect(parseNotificationDate('2026-12-01T10:00:00+02:00').toISOString()).toBe('2026-12-01T08:00:00.000Z');
  });
});

describe('formatNotificationTime', () => {
  it('formats invalid, just now, minutes, hours, yesterday, and older dates', () => {
    const fixedNow = new Date('2026-12-28T12:00:00Z').getTime();
    const nowSpy = jest.spyOn(Date, 'now').mockReturnValue(fixedNow);
    try {
      expect(formatNotificationTime(null)).toBe('');
      expect(formatNotificationTime('not-a-date')).toBe('');
      expect(formatNotificationTime(fixedNow - 10_000)).toMatch(/^just now · /);
      expect(formatNotificationTime(fixedNow - 5 * 60_000)).toMatch(/^5m ago · /);
      expect(formatNotificationTime(fixedNow - 3 * 3_600_000)).toMatch(/^3h ago · /);
      expect(formatNotificationTime(fixedNow - 26 * 3_600_000)).toMatch(/^yesterday · /);
      expect(formatNotificationTime(fixedNow - 5 * 86_400_000)).toMatch(/ · /);
    } finally {
      nowSpy.mockRestore();
    }
  });
});
