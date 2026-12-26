/**
 * Natural, human-feeling reminder planner (pure TypeScript, no Expo/React imports).
 *
 * Replaces rigid repeating 13:30 / 20:30 alarms with a rolling 7-day plan where:
 * - Each day lands at an organic, non-round minute (never exact :00 or :30 clockwork).
 * - Copy varies by day-of-week, time-of-day, and real logging momentum (no repeated spam).
 * - Redundant midday pings are skipped when the user has already been actively logging today.
 */

export const NATURAL_DAILY_PREFIX = 'natural_daily_';
export const NATURAL_DAYS_AHEAD = 7;

export interface ReminderMoodContext {
  entriesToday?: number;
  currentStreak?: number;
  activeDaysThisWeek?: number;
  lastLoggedAtMs?: number | null;
}

export interface NaturalDailyReminder {
  id: string;
  slot: 'midday' | 'evening';
  title: string;
  body: string;
  date: Date;
  screen: string;
}

interface CopyPair {
  title: string;
  body: string;
}

const MIN_LEAD_MS = 60_000;

/** Deterministic FNV-1a-style hash so rescheduling on the same day keeps stable, natural times. */
export function seededHash(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h >>> 0);
}

function dayKey(date: Date): string {
  return `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}${String(date.getDate()).padStart(2, '0')}`;
}

/** Shifts a target timestamp to a natural non-round minute inside `[minOffsetMin, maxOffsetMin]`. */
export function humanizeMinutes(base: Date, seed: string, minOffsetMin: number, maxOffsetMin: number): Date {
  const span = Math.max(1, maxOffsetMin - minOffsetMin + 1);
  let offset = minOffsetMin + (seededHash(seed) % span);
  const candidate = new Date(base.getTime() + offset * 60_000);
  const m = candidate.getMinutes();
  // Avoid clockwork :00 / :30 minutes so nudges feel human rather than cron-scheduled.
  if (m === 0 || m === 30) {
    offset = offset < maxOffsetMin ? offset + 3 : offset - 4;
    return new Date(base.getTime() + offset * 60_000);
  }
  return candidate;
}

const WEEKDAY_MIDDAY_QUIET: CopyPair[] = [
  { title: 'Lunch or coffee run?', body: 'Jot down anything quick while it is still fresh.' },
  { title: 'Midday pause', body: 'A small spend or two today? Quick note keeps your week honest.' },
  { title: 'Halfway through the day', body: 'Catch morning travel, snacks, or errands before they slip away.' },
  { title: 'Quick check-in', body: 'No rush — log anything from earlier, or enjoy a rare zero-spend day.' },
  { title: 'Afternoon breather', body: 'Got a receipt or cash spend? Two taps now saves guessing tonight.' },
];

const WEEKEND_MIDDAY_QUIET: CopyPair[] = [
  { title: 'Weekend mode', body: 'Out for brunch, cabs, or plans? Drop a note so Monday stays effortless.' },
  { title: 'Easy weekend check-in', body: 'Anything fun on the tab so far? Log it whenever you have a spare moment.' },
  { title: 'Relaxed pace today', body: 'Quick tap for any cash or small weekend spends — enjoy your day.' },
];

const WEEKDAY_EVENING_EMPTY: CopyPair[] = [
  { title: 'Before the day wraps', body: 'Take a calm moment to note today — even small cash spends count.' },
  { title: 'Evening reset', body: 'A quick check keeps your spending picture clear all week.' },
  { title: 'Quiet evening note', body: 'Spend anything today, or was it a clean no-spend win?' },
  { title: 'Closing out the day', body: 'One fast entry now keeps tomorrow light and accurate.' },
  { title: 'Anything left from today?', body: 'Groceries, commute, dinner — toss it in before winding down.' },
];

const WEEKEND_EVENING_EMPTY: CopyPair[] = [
  { title: 'Sunday wind-down', body: 'Skim the weekend spends while memories are still fresh.' },
  { title: 'Weekend wrap', body: 'A quick entry tonight keeps next week’s cash flow sharp.' },
  { title: 'Good evening', body: 'Anything from errands or plans today worth logging?' },
];

const MORNING_VARIANTS: CopyPair[] = [
  { title: 'Morning snapshot', body: 'A quick glance at your safe daily spend sets the tone for today.' },
  { title: 'Heads-up for today', body: 'Check what is still left in this week’s budget before plans kick off.' },
  { title: 'Fresh start today', body: 'Keep an eye on upcoming bills and pace your spending comfortably.' },
  { title: 'New day, clear numbers', body: 'One quick peek at your balance keeps every choice stress-free.' },
];

const WEEKLY_REVIEW_VARIANTS: CopyPair[] = [
  { title: 'How did your week go?', body: 'See where the money went and what felt worth it this week.' },
  { title: 'Your week in numbers', body: 'Spot your top categories and celebrate a steady savings week.' },
  { title: 'Quick Sunday recap', body: 'Five minutes reviewing this week makes next week feel lighter.' },
];

/** Computes or performs `pick morning copy`. */
export function pickMorningCopy(now: Date = new Date()): CopyPair {
  return MORNING_VARIANTS[seededHash(`morning-${dayKey(now)}`) % MORNING_VARIANTS.length];
}

/** Computes or performs `pick weekly review copy`. */
export function pickWeeklyReviewCopy(now: Date = new Date()): CopyPair {
  return WEEKLY_REVIEW_VARIANTS[seededHash(`weekly-${dayKey(now)}`) % WEEKLY_REVIEW_VARIANTS.length];
}

function pickDailyCopy(
  slot: 'midday' | 'evening',
  targetDay: Date,
  dayIndex: number,
  ctx?: ReminderMoodContext
): CopyPair {
  const isWeekend = targetDay.getDay() === 0 || targetDay.getDay() === 6;
  const seed = `${slot}-${dayKey(targetDay)}`;
  const idx = seededHash(seed);
  const streak = ctx?.currentStreak ?? 0;
  const entriesToday = ctx?.entriesToday ?? 0;

  // Day 0 (today) uses live user momentum so copy reacts directly to what they actually did.
  if (dayIndex === 0) {
    if (slot === 'evening' && entriesToday > 0) {
      const noun = entriesToday === 1 ? 'entry' : 'entries';
      return {
        title: streak >= 3 ? `Nice rhythm — ${streak}-day streak` : 'Nice work today',
        body: `You already logged ${entriesToday} ${noun} today. Anything tiny left from tonight?`,
      };
    }
    if (slot === 'evening' && entriesToday === 0 && streak >= 2) {
      return {
        title: `Keep your ${streak}-day streak alive`,
        body: 'One quick check-in before bed locks in today’s momentum.',
      };
    }
    if (slot === 'midday' && entriesToday >= 1) {
      return {
        title: 'Off to a solid start',
        body: `${entriesToday} logged already today — keep the pace if anything else pops up.`,
      };
    }
  }

  if (slot === 'midday') {
    const pool = isWeekend ? WEEKEND_MIDDAY_QUIET : WEEKDAY_MIDDAY_QUIET;
    return pool[idx % pool.length];
  }

  const pool = isWeekend ? WEEKEND_EVENING_EMPTY : WEEKDAY_EVENING_EMPTY;
  return pool[idx % pool.length];
}

/**
 * Generates up to `daysAhead` days of organic midday + evening check-in notifications.
 * Skips redundant midday pings today when the user has already logged actively.
 */
export function buildNaturalDailyPlan(
  now: Date = new Date(),
  ctx?: ReminderMoodContext,
  daysAhead: number = NATURAL_DAYS_AHEAD
): NaturalDailyReminder[] {
  const plan: NaturalDailyReminder[] = [];
  const entriesToday = ctx?.entriesToday ?? 0;
  const recentlyLogged =
    typeof ctx?.lastLoggedAtMs === 'number' &&
    ctx.lastLoggedAtMs > 0 &&
    now.getTime() - ctx.lastLoggedAtMs < 3 * 60 * 60 * 1000;

  for (let d = 0; d < daysAhead; d++) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + d);
    const key = dayKey(day);
    const isWeekend = day.getDay() === 0 || day.getDay() === 6;

    // 1. Midday slot: skip today if user already logged >= 2 entries or logged within 3 hours.
    const skipMiddayToday = d === 0 && (entriesToday >= 2 || recentlyLogged);
    if (!skipMiddayToday) {
      const baseMidday = new Date(day.getFullYear(), day.getMonth(), day.getDate(), isWeekend ? 13 : 12, 45, 0);
      const fireAt = humanizeMinutes(baseMidday, `midday-${key}`, 0, isWeekend ? 100 : 95);
      if (fireAt.getTime() > now.getTime() + MIN_LEAD_MS) {
        const copy = pickDailyCopy('midday', day, d, ctx);
        plan.push({
          id: `${NATURAL_DAILY_PREFIX}midday_${key}`,
          slot: 'midday',
          title: copy.title,
          body: copy.body,
          date: fireAt,
          screen: '/(tabs)/add-expense',
        });
      }
    }

    // 2. Evening slot: shifts organically between ~19:50 and ~21:40 (never exact :00/:30).
    const baseEvening = new Date(day.getFullYear(), day.getMonth(), day.getDate(), isWeekend ? 20 : 19, 50, 0);
    const fireEvening = humanizeMinutes(baseEvening, `evening-${key}`, 0, 105);
    if (fireEvening.getTime() > now.getTime() + MIN_LEAD_MS) {
      const copy = pickDailyCopy('evening', day, d, ctx);
      plan.push({
        id: `${NATURAL_DAILY_PREFIX}evening_${key}`,
        slot: 'evening',
        title: copy.title,
        body: copy.body,
        date: fireEvening,
        screen: '/(tabs)/add-expense',
      });
    }
  }

  return plan.sort((a, b) => a.date.getTime() - b.date.getTime());
}
