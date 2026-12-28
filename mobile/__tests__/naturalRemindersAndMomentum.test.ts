/**
 * @file naturalRemindersAndMomentum.test.ts
 * @description Unit tests for `naturalReminders` scheduling copy/timing and
 * `loggingMomentum` streak, milestone, encouragement, and celebration helpers.
 */
import {
  NATURAL_DAILY_PREFIX,
  buildNaturalDailyPlan,
  humanizeMinutes,
  pickMorningCopy,
  pickWeeklyReviewCopy,
} from '../utils/reminders/naturalReminders';
import {
  buildSaveCelebrationMessage,
  computeLoggingMomentum,
} from '../utils/insights/loggingMomentum';

describe('naturalReminders', () => {
  it('avoids exact :00 and :30 clockwork minutes across days and varies times naturally', () => {
    const now = new Date(2026, 11, 14, 8, 0, 0); // Monday 8:00 AM
    const plan = buildNaturalDailyPlan(now, { entriesToday: 0, currentStreak: 0 }, 7);

    expect(plan.length).toBe(14);
    const middayMinutes = new Set<number>();
    const eveningMinutes = new Set<number>();

    for (const item of plan) {
      expect(item.id.startsWith(NATURAL_DAILY_PREFIX)).toBe(true);
      const mins = item.date.getMinutes();
      expect(mins).not.toBe(0);
      expect(mins).not.toBe(30);
      if (item.slot === 'midday') middayMinutes.add(mins);
      else eveningMinutes.add(mins);
    }

    expect(middayMinutes.size).toBeGreaterThan(2);
    expect(eveningMinutes.size).toBeGreaterThan(2);
  });

  it('skips redundant midday reminder when user already logged actively today, and keeps midday copy for 1 earlier entry', () => {
    const now = new Date(2026, 11, 14, 10, 0, 0);
    const skipped = buildNaturalDailyPlan(now, { entriesToday: 2, currentStreak: 3 }, 3);
    expect(skipped.some((i) => i.id === `${NATURAL_DAILY_PREFIX}midday_20261214`)).toBe(false);

    const recent = buildNaturalDailyPlan(now, { entriesToday: 1, lastLoggedAtMs: now.getTime() - 30 * 60_000 }, 3);
    expect(recent.some((i) => i.id === `${NATURAL_DAILY_PREFIX}midday_20261214`)).toBe(false);

    const oneEarlier = buildNaturalDailyPlan(now, { entriesToday: 1, lastLoggedAtMs: now.getTime() - 4 * 60 * 60_000 }, 1);
    expect(oneEarlier.find((i) => i.slot === 'midday')?.title).toBe('Off to a solid start');
  });

  it('adapts today evening copy to active streak and logged count', () => {
    const now = new Date(2026, 11, 14, 10, 0, 0);
    const streakPlan = buildNaturalDailyPlan(now, { entriesToday: 0, currentStreak: 5 }, 1);
    expect(streakPlan.find((i) => i.slot === 'evening')?.title).toContain('5-day streak');

    const loggedPlan = buildNaturalDailyPlan(now, { entriesToday: 3, currentStreak: 4 }, 1);
    expect(loggedPlan.find((i) => i.slot === 'evening')?.body).toContain('3 entries today');
  });

  it('keeps humanizeMinutes non-round and deterministic for the same seed', () => {
    const base = new Date(2026, 11, 15, 9, 0, 0);
    const a = humanizeMinutes(base, 'bill_1', 8, 97);
    const b = humanizeMinutes(base, 'bill_1', 8, 97);
    expect(a.getTime()).toBe(b.getTime());
    expect(a.getMinutes()).not.toBe(0);
    expect(a.getMinutes()).not.toBe(30);
    expect(pickMorningCopy(base).title.length).toBeGreaterThan(3);
    expect(pickWeeklyReviewCopy(base).title.length).toBeGreaterThan(3);
  });
});

describe('loggingMomentum', () => {
  const daysBack = (now: Date, count: number) =>
    Array.from({ length: count }, (_, i) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - i));

  it('computes current streak, best streak, weekly rhythm, and milestones accurately', () => {
    const now = new Date(2026, 11, 19, 18, 0, 0);
    const dates = ['2026-12-10', '2026-12-11', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-19'];
    const m = computeLoggingMomentum(dates, now, 5);
    expect(m.currentStreak).toBe(3);
    expect(m.bestStreak).toBe(3);
    expect(m.entriesToday).toBe(2);
    expect(m.activeDaysThisWeek).toBe(3);
    expect(m.milestone).toBe('3-Day Spark');
    expect(m.nextMilestone).toBe('7-Day Rhythm');
    expect(buildSaveCelebrationMessage(m, true)).toContain('3-Day Spark');
  });

  it('keeps streak alive when last entry was yesterday and handles empty/invalid inputs', () => {
    const now = new Date(2026, 11, 19, 10, 0, 0);
    const m = computeLoggingMomentum(['2026-12-17', '2026-12-18', null, undefined, '', 'not-a-date'], now, 5);
    expect(m.currentStreak).toBe(2);
    expect(m.entriesToday).toBe(0);
    expect(m.encouragement).toContain('2-day streak');

    const empty = computeLoggingMomentum([], now, 5);
    expect(empty.milestone).toBeNull();
    expect(empty.nextMilestone).toBe('First Entry');
    expect(empty.encouragement).toContain('first transaction');

    const singleToday = computeLoggingMomentum([now.getTime()], now, 5);
    expect(singleToday.milestone).toBe('First Entry');
    expect(singleToday.encouragement).toContain('Logged 1 today');

    const pastOnly = computeLoggingMomentum(['2026-12-01'], now, 5);
    expect(pastOnly.encouragement).toContain('Fresh day');
  });

  it('covers 7/14/30-day and 100-entry milestones and all celebration messages', () => {
    const now = new Date(2026, 11, 19, 18, 0, 0);

    const m7 = computeLoggingMomentum(daysBack(now, 7), now, 5);
    expect(m7.milestone).toBe('7-Day Rhythm');
    expect(m7.encouragement).toContain('7-day streak going strong');
    expect(buildSaveCelebrationMessage(m7, true)).toContain('7-Day Rhythm');

    const m14 = computeLoggingMomentum(daysBack(now, 14), now, 5);
    expect(m14.milestone).toBe('14-Day Habit');
    expect(buildSaveCelebrationMessage(m14, true)).toContain('14-Day Habit');

    const m30 = computeLoggingMomentum(daysBack(now, 30), now, 5);
    expect(m30.milestone).toBe('30-Day Mastery');
    expect(buildSaveCelebrationMessage(m30, true)).toContain('30-Day Mastery');

    const m100 = computeLoggingMomentum(Array.from({ length: 100 }, () => '2026-12-01'), now, 5);
    expect(m100.milestone).toBe('100 Entries');
    expect(m100.nextMilestone).toBeNull();

    const m2 = computeLoggingMomentum(daysBack(now, 2), now, 5);
    expect(buildSaveCelebrationMessage(m2, true)).toContain('2-day streak kept alive');
    expect(buildSaveCelebrationMessage(m2, false)).toContain('1 today');
    expect(buildSaveCelebrationMessage(m7, false)).toContain('Weekly goal reached');
  });
});
