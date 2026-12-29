/**
 * @file naturalRemindersCoverage.test.ts
 * @description Unit tests for naturalReminders planner covering streaks, weekend/weekday pools, and non-round times.
 */
import {
  buildNaturalDailyPlan,
  humanizeMinutes,
  NATURAL_DAILY_PREFIX,
  pickMorningCopy,
  pickWeeklyReviewCopy,
  seededHash,
} from '../utils/reminders/naturalReminders';

describe('naturalReminders', () => {
  it('computes deterministic hashes and avoids exact :00 / :30 minutes', () => {
    expect(seededHash('abc')).toBe(seededHash('abc'));
    expect(seededHash('abc')).not.toBe(seededHash('def'));

    // Find a seed that lands directly on :00 or :30 to cover the nudge branch
    const base = new Date(2026, 11, 28, 12, 0, 0);
    for (let i = 0; i < 60; i += 1) {
      const result = humanizeMinutes(base, `seed-${i}`, 0, 30);
      expect(result.getMinutes()).not.toBe(0);
      expect(result.getMinutes()).not.toBe(30);
    }

    // Also test span = 1 hitting the `offset < maxOffsetMin ? +3 : -4` else branch
    const exactBase = new Date(2026, 11, 28, 12, 30, 0);
    const nudgedBack = humanizeMinutes(exactBase, 'only-one', 0, 0);
    expect(nudgedBack.getMinutes()).toBe(26);
  });

  it('picks morning and weekly review copy deterministically', () => {
    const now = new Date(2026, 11, 28, 9, 0, 0);
    expect(pickMorningCopy(now)).toEqual(pickMorningCopy(now));
    expect(pickMorningCopy().title).toBeTruthy();
    expect(pickWeeklyReviewCopy(now)).toEqual(pickWeeklyReviewCopy(now));
    expect(pickWeeklyReviewCopy().title).toBeTruthy();
  });

  it('builds a rolling 7-day plan reacting to entriesToday, streaks, and recent logs', () => {
    // Morning on a Monday (weekday) with 1 entry today and a 4-day streak
    const mondayMorning = new Date(2026, 11, 28, 9, 0, 0);
    const activePlan = buildNaturalDailyPlan(mondayMorning, {
      entriesToday: 1,
      currentStreak: 4,
    });
    expect(activePlan.length).toBeGreaterThanOrEqual(12);
    expect(activePlan[0].id.startsWith(NATURAL_DAILY_PREFIX)).toBe(true);
    expect(activePlan.find((p) => p.slot === 'midday')?.title).toBe('Off to a solid start');
    expect(activePlan.find((p) => p.slot === 'evening')?.title).toContain('4-day streak');

    // Plural entries + low streak (<3) + recentlyLogged skips midday today
    const recentlyLoggedPlan = buildNaturalDailyPlan(mondayMorning, {
      entriesToday: 3,
      currentStreak: 1,
      lastLoggedAtMs: mondayMorning.getTime() - 10 * 60 * 1000,
    });
    expect(recentlyLoggedPlan[0].slot).toBe('evening');
    expect(recentlyLoggedPlan[0].title).toBe('Nice work today');
    expect(recentlyLoggedPlan[0].body).toContain('3 entries');

    // Zero entries today with active streak >= 2 nudges to keep streak alive
    const streakPlan = buildNaturalDailyPlan(mondayMorning, {
      entriesToday: 0,
      currentStreak: 5,
    });
    const todayEvening = streakPlan.find((p) => p.slot === 'evening');
    expect(todayEvening?.title).toBe('Keep your 5-day streak alive');

    // Default arguments (weekend day coverage included inside 7-day span)
    const defaultPlan = buildNaturalDailyPlan();
    expect(Array.isArray(defaultPlan)).toBe(true);
  });
});
