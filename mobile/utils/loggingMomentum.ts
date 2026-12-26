/**
 * Computes calm, grounded logging momentum (streaks, weekly rhythm, milestones)
 * so recording transactions feels rewarding rather than monotonous.
 */

export interface LoggingMomentum {
  currentStreak: number;
  bestStreak: number;
  totalEntries: number;
  entriesToday: number;
  entriesThisWeek: number;
  activeDaysThisWeek: number;
  weeklyGoal: number;
  weeklyProgressPct: number;
  milestone: string | null;
  nextMilestone: string | null;
  encouragement: string;
}

const DAY_MS = 86_400_000;

function toLocalDayKey(input: Date | string | number): string | null {
  if (typeof input === 'string') {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(input.trim());
    if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  }
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) return null;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function keyToDayIndex(key: string): number {
  const [y, m, d] = key.split('-').map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / DAY_MS);
}

function pickMilestone(streak: number, total: number): { current: string | null; next: string | null } {
  if (total >= 100) return { current: '100 Entries', next: null };
  if (streak >= 30) return { current: '30-Day Mastery', next: '100 Entries' };
  if (streak >= 14) return { current: '14-Day Habit', next: '30-Day Mastery' };
  if (streak >= 7) return { current: '7-Day Rhythm', next: '14-Day Habit' };
  if (streak >= 3) return { current: '3-Day Spark', next: '7-Day Rhythm' };
  if (total >= 1) return { current: 'First Entry', next: '3-Day Spark' };
  return { current: null, next: 'First Entry' };
}

/** Computes or performs `compute logging momentum`. */
export function computeLoggingMomentum(
  dateValues: (string | Date | number | null | undefined)[],
  now: Date = new Date(),
  weeklyGoal = 5
): LoggingMomentum {
  const dayCounts = new Map<string, number>();
  let totalEntries = 0;

  for (const val of dateValues) {
    if (val === null || val === undefined || val === '') continue;
    const key = toLocalDayKey(val);
    if (!key) continue;
    totalEntries++;
    dayCounts.set(key, (dayCounts.get(key) ?? 0) + 1);
  }

  const todayKey = toLocalDayKey(now)!;
  const todayIdx = keyToDayIndex(todayKey);
  const entriesToday = dayCounts.get(todayKey) ?? 0;

  // Rolling 7-day window (including today)
  let entriesThisWeek = 0;
  let activeDaysThisWeek = 0;
  for (let i = 0; i < 7; i++) {
    const dt = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    const k = toLocalDayKey(dt)!;
    const count = dayCounts.get(k) ?? 0;
    if (count > 0) {
      activeDaysThisWeek++;
      entriesThisWeek += count;
    }
  }

  const sortedIndices = [...dayCounts.keys()].map(keyToDayIndex).sort((a, b) => a - b);

  // Best streak ever
  let bestStreak = 0;
  let run = 0;
  let prev = -999999;
  for (const idx of sortedIndices) {
    if (idx === prev + 1) run++;
    else run = 1;
    if (run > bestStreak) bestStreak = run;
    prev = idx;
  }

  // Current active streak (continues if logged today OR yesterday)
  let currentStreak = 0;
  const anchor = dayCounts.has(todayKey) ? todayIdx : dayCounts.has(toLocalDayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1))!) ? todayIdx - 1 : -1;
  if (anchor >= 0) {
    const set = new Set(sortedIndices);
    let cursor = anchor;
    while (set.has(cursor)) {
      currentStreak++;
      cursor--;
    }
  }

  const weeklyProgressPct = Math.min(100, Math.round((activeDaysThisWeek / Math.max(1, weeklyGoal)) * 100));
  const { current: milestone, next: nextMilestone } = pickMilestone(currentStreak, totalEntries);

  let encouragement: string;
  if (entriesToday > 0 && currentStreak >= 7) {
    encouragement = `${currentStreak}-day streak going strong — clarity compounds daily.`;
  } else if (entriesToday > 0 && currentStreak >= 3) {
    encouragement = `Logged today! ${7 - Math.min(7, currentStreak)} more ${7 - currentStreak === 1 ? 'day' : 'days'} to hit 7-Day Rhythm.`;
  } else if (entriesToday > 0) {
    encouragement = `Logged ${entriesToday} today — quick check-ins make month-end effortless.`;
  } else if (currentStreak >= 2) {
    encouragement = `One entry today keeps your ${currentStreak}-day streak alive.`;
  } else if (totalEntries > 0) {
    encouragement = `Fresh day — log your first entry to spark a new streak.`;
  } else {
    encouragement = `Log your first transaction to kick off your tracking streak.`;
  }

  return {
    currentStreak,
    bestStreak,
    totalEntries,
    entriesToday,
    entriesThisWeek,
    activeDaysThisWeek,
    weeklyGoal,
    weeklyProgressPct,
    milestone,
    nextMilestone,
    encouragement,
  };
}

/** Short, motivating confirmation text shown right after recording a new entry. */
export function buildSaveCelebrationMessage(momentum: LoggingMomentum, wasFirstToday: boolean): string {
  if (wasFirstToday && momentum.currentStreak === 3) {
    return 'Logged! 3-Day Spark unlocked — nice consistency.';
  }
  if (wasFirstToday && momentum.currentStreak === 7) {
    return 'Logged! 7-Day Rhythm unlocked — a full week on track.';
  }
  if (wasFirstToday && momentum.currentStreak === 14) {
    return 'Logged! 14-Day Habit unlocked — tracking is second nature now.';
  }
  if (wasFirstToday && momentum.currentStreak === 30) {
    return 'Logged! 30-Day Mastery unlocked — remarkable consistency.';
  }
  if (wasFirstToday && momentum.currentStreak >= 2) {
    return `Logged! ${momentum.currentStreak}-day streak kept alive.`;
  }
  if (momentum.activeDaysThisWeek >= momentum.weeklyGoal) {
    return `Logged! Weekly goal reached (${momentum.activeDaysThisWeek}/${momentum.weeklyGoal} days).`;
  }
  return `Logged! ${momentum.entriesToday} today · ${momentum.activeDaysThisWeek}/${momentum.weeklyGoal} days this week.`;
}
