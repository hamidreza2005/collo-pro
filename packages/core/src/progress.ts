import { z } from 'zod';
import { addDays } from './dates.ts';
import { DateSchema } from './schema.ts';

/** Distinct cards practised per day to keep the streak going. */
export const DEFAULT_DAILY_GOAL = 10;
/** A freeze is earned for every this many goal days in a row. */
export const FREEZE_EVERY = 7;
/** Most freezes that can be saved up. */
export const MAX_FREEZES = 2;
/** Days of history the progress endpoint returns for the heatmap (26 full weeks). */
export const CALENDAR_DAYS = 182;

/** Default reminder window, in the learner's local time: a random minute between 1pm and 10pm. */
export const DEFAULT_REMINDER_START_HOUR = 13;
export const DEFAULT_REMINDER_END_HOUR = 22;

export function isValidTimezone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

const hour = z.number().int().min(0).max(24);

export const SettingsSchema = z
  .object({
    dailyGoal: z.number().int().min(1).max(200),
    /** IANA name, e.g. "Asia/Tehran". The server needs it to know the learner's day and reminder time. */
    timezone: z.string().refine(isValidTimezone, { message: 'Unknown timezone' }),
    reminders: z.object({
      enabled: z.boolean(),
      startHour: hour,
      endHour: hour,
    }),
  })
  .refine((s) => s.reminders.endHour > s.reminders.startHour, {
    message: 'The reminder window must end after it starts',
    path: ['reminders', 'endHour'],
  });
export type Settings = z.infer<typeof SettingsSchema>;

export const DEFAULT_SETTINGS: Settings = {
  dailyGoal: DEFAULT_DAILY_GOAL,
  timezone: 'UTC',
  reminders: { enabled: false, startHour: DEFAULT_REMINDER_START_HOUR, endHour: DEFAULT_REMINDER_END_HOUR },
};

/** Practice that isn't graded: a warm-up card or a speaking take. Reviews are logged by the review endpoint. */
export const ActivityInputSchema = z.object({
  cardId: z.string().min(1).max(100),
  kind: z.enum(['warmup', 'speak']),
  today: DateSchema,
});
export type ActivityKind = 'review' | 'warmup' | 'speak';

export interface NewActivity {
  cardId: string;
  kind: ActivityKind;
  grade?: number;
  day: string;
  /** The daily goal when this happened, so a later change to the goal doesn't rewrite past days. */
  goal: number;
}

/** One day of history: how many distinct cards were practised, and the goal that applied. */
export interface DayActivity {
  day: string;
  cards: number;
  goal: number;
}

/** met: goal reached. frozen: missed, but a freeze kept the streak. partial: some practice, goal not reached. */
export type DayStatus = 'met' | 'frozen' | 'partial' | 'none';

export interface TodayProgress {
  day: string;
  cards: number;
  goal: number;
  met: boolean;
  /** Days in a row, including today only once today's goal is reached. */
  streak: number;
  freezes: number;
}

export interface StreakSummary extends TodayProgress {
  longest: number;
  statuses: Map<string, DayStatus>;
}

/**
 * Walks the history day by day. A goal day adds one to the streak and every FREEZE_EVERY goal days in a row
 * earn a freeze. A missed day uses a freeze if one is saved, otherwise the streak goes back to 0.
 * Today never breaks the streak: it only counts once the goal is reached.
 */
export function computeStreak(activity: DayActivity[], today: string, currentGoal: number): StreakSummary {
  const byDay = new Map(activity.map((a) => [a.day, a]));
  const statuses = new Map<string, DayStatus>();
  let streak = 0;
  let longest = 0;
  let freezes = 0;
  let run = 0;

  const earn = () => {
    streak++;
    run++;
    if (run % FREEZE_EVERY === 0 && freezes < MAX_FREEZES) freezes++;
    longest = Math.max(longest, streak);
  };

  const first = activity.reduce<string | null>((min, a) => (min === null || a.day < min ? a.day : min), null);
  if (first !== null) {
    for (let d = first; d < today; d = addDays(d, 1)) {
      const a = byDay.get(d);
      if (a && a.cards >= a.goal) {
        statuses.set(d, 'met');
        earn();
      } else if (streak > 0 && freezes > 0) {
        freezes--;
        statuses.set(d, 'frozen');
      } else {
        statuses.set(d, a && a.cards > 0 ? 'partial' : 'none');
        streak = 0;
        run = 0;
      }
    }
  }

  const cards = byDay.get(today)?.cards ?? 0;
  const met = cards >= currentGoal;
  if (met) earn();
  statuses.set(today, met ? 'met' : cards > 0 ? 'partial' : 'none');

  return { day: today, cards, goal: currentGoal, met, streak, freezes, longest, statuses };
}

export interface CalendarDay {
  day: string;
  cards: number;
  status: DayStatus;
}

/** Body of GET /api/progress. */
export interface ProgressResponse {
  success: true;
  today: TodayProgress;
  longest: number;
  /** Distinct cards practised, all time. */
  totalCards: number;
  /** Oldest first, ending today. */
  calendar: CalendarDay[];
}

export function buildCalendar(summary: StreakSummary, activity: DayActivity[], days = CALENDAR_DAYS): CalendarDay[] {
  const cardsByDay = new Map(activity.map((a) => [a.day, a.cards]));
  const out: CalendarDay[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const day = addDays(summary.day, -i);
    out.push({ day, cards: cardsByDay.get(day) ?? 0, status: summary.statuses.get(day) ?? 'none' });
  }
  return out;
}

export function todayOf(summary: StreakSummary): TodayProgress {
  const { day, cards, goal, met, streak, freezes } = summary;
  return { day, cards, goal, met, streak, freezes };
}

/** The date (YYYY-MM-DD) and minute of the day (0-1439) at `now` in a timezone. */
export function localClock(now: Date, timezone: string): { day: string; minute: number } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  );
  return { day: `${parts.year}-${parts.month}-${parts.day}`, minute: Number(parts.hour) * 60 + Number(parts.minute) };
}

/** The reminder planned for one local day. minute -1 means no reminder that day (the window had passed). */
export interface ReminderPlan {
  day: string;
  minute: number;
  sent: boolean;
}

/**
 * Picks a random minute in [startHour, endHour) for the day. When the plan is made partway through the
 * window (the first tick after midnight is the usual case, but also after turning reminders on in the
 * afternoon), the minute is picked from what is left of the window.
 */
export function planReminder(
  day: string,
  nowMinute: number,
  startHour: number,
  endHour: number,
  random: () => number = Math.random,
): ReminderPlan {
  const from = Math.max(startHour * 60, nowMinute);
  const to = endHour * 60;
  if (from >= to) return { day, minute: -1, sent: false };
  return { day, minute: from + Math.floor(random() * (to - from)), sent: false };
}

export interface ReminderMessage {
  title: string;
  body: string;
}

/** Notification text. Mixes up the wording so the daily ping doesn't feel like a robot. */
export function reminderMessage(
  today: TodayProgress,
  due: number,
  random: () => number = Math.random,
): ReminderMessage {
  const pick = <T>(list: T[]): T => list[Math.floor(random() * list.length)] as T;
  const left = Math.max(0, today.goal - today.cards);
  const dueText = due > 0 ? `${due} card${due === 1 ? '' : 's'} due. ` : '';

  if (today.cards > 0) {
    return {
      title: pick([`Only ${left} to go!`, `So close: ${left} more word${left === 1 ? '' : 's'}`, 'Finish strong 💪']),
      body: `You've done ${today.cards} of ${today.goal} today. ${dueText}Wrap it up in a couple of minutes.`,
    };
  }
  if (today.streak > 0) {
    const n = today.streak;
    return {
      title: pick([`🔥 Keep your ${n}-day streak alive`, `Day ${n + 1} is waiting 🔥`, `Don't lose ${n} days of work`]),
      body: `${dueText}${today.goal} words keeps the streak going.${today.freezes > 0 ? ' (A freeze has your back, but why use it?)' : ''}`,
    };
  }
  return {
    title: pick(["Time for today's words", 'Five minutes of English?', 'Your phrases miss you 👋']),
    body: `${dueText}Do ${today.goal} words today and start a new streak.`,
  };
}

/** Body of GET/PUT /api/settings. */
export interface SettingsResponse {
  success: true;
  settings: Settings;
  /** False on hosts without a scheduler (Vercel), where reminders can't be sent. */
  remindersAvailable: boolean;
  /** Devices subscribed to reminders. */
  devices: number;
}

/** Body of POST /api/push/subscriptions: what PushSubscription.toJSON() returns. */
export const PushSubscriptionSchema = z.object({
  endpoint: z.url({ protocol: /^https$/ }).max(2000),
  keys: z.object({ p256dh: z.string().min(1).max(200), auth: z.string().min(1).max(100) }),
});

export const PushUnsubscribeSchema = z.object({ endpoint: z.string().min(1).max(2000) });
