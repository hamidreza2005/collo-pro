import { describe, expect, it } from 'vitest';
import { addDays } from './dates.ts';
import {
  buildCalendar,
  computeStreak,
  type DayActivity,
  localClock,
  MAX_FREEZES,
  planReminder,
  reminderMessage,
  SettingsSchema,
} from './progress.ts';

const TODAY = '2026-11-29';
/** Builds history from a pattern read oldest to newest, ending yesterday: "x" goal met, "p" partial, "." nothing. */
function history(pattern: string, goal = 10): DayActivity[] {
  const out: DayActivity[] = [];
  [...pattern].forEach((ch, i) => {
    const day = addDays(TODAY, i - pattern.length);
    if (ch === 'x') out.push({ day, cards: goal, goal });
    if (ch === 'p') out.push({ day, cards: 3, goal });
  });
  return out;
}

describe('computeStreak', () => {
  it('is all zeros with no history', () => {
    const s = computeStreak([], TODAY, 10);
    expect(s).toMatchObject({ streak: 0, longest: 0, freezes: 0, cards: 0, met: false });
  });

  it('counts days in a row up to yesterday, and today once its goal is met', () => {
    expect(computeStreak(history('xxx'), TODAY, 10).streak).toBe(3);
    const withToday = computeStreak([...history('xxx'), { day: TODAY, cards: 10, goal: 10 }], TODAY, 10);
    expect(withToday).toMatchObject({ streak: 4, met: true, cards: 10 });
  });

  it('does not break the streak while today is still in progress', () => {
    const s = computeStreak([...history('xx'), { day: TODAY, cards: 4, goal: 10 }], TODAY, 10);
    expect(s).toMatchObject({ streak: 2, met: false, cards: 4 });
    expect(s.statuses.get(TODAY)).toBe('partial');
  });

  it('resets after a missed day with no freeze, and keeps the longest', () => {
    const s = computeStreak(history('xxxxx.xx'), TODAY, 10);
    expect(s.streak).toBe(2);
    expect(s.longest).toBe(5);
  });

  it('a partial day is a missed day', () => {
    expect(computeStreak(history('xxxpx'), TODAY, 10).streak).toBe(1);
  });

  it('earns a freeze every 7 goal days and spends it on a missed day', () => {
    const s = computeStreak(history('xxxxxxx.xx'), TODAY, 10);
    expect(s.streak).toBe(9);
    expect(s.freezes).toBe(0);
    expect(s.statuses.get(addDays(TODAY, -3))).toBe('frozen');
  });

  it(`saves up at most ${MAX_FREEZES} freezes`, () => {
    expect(computeStreak(history('x'.repeat(35)), TODAY, 10).freezes).toBe(MAX_FREEZES);
  });

  it('judges past days by the goal that applied then', () => {
    const past: DayActivity[] = [{ day: addDays(TODAY, -1), cards: 5, goal: 5 }];
    expect(computeStreak(past, TODAY, 20).streak).toBe(1);
  });

  it('builds a calendar ending today', () => {
    const activity = history('x.p');
    const cal = buildCalendar(computeStreak(activity, TODAY, 10), activity, 4);
    expect(cal.map((d) => d.status)).toEqual(['met', 'none', 'partial', 'none']);
    expect(cal.at(-1)?.day).toBe(TODAY);
  });
});

describe('reminders', () => {
  it('reads the local clock in a timezone', () => {
    const now = new Date('2026-11-29T20:45:00Z');
    expect(localClock(now, 'Asia/Tehran')).toEqual({ day: '2026-11-30', minute: 15 });
    expect(localClock(now, 'America/New_York')).toEqual({ day: '2026-11-29', minute: 15 * 60 + 45 });
  });

  it('picks a minute inside the window', () => {
    expect(planReminder(TODAY, 0, 13, 22, () => 0).minute).toBe(13 * 60);
    expect(planReminder(TODAY, 0, 13, 22, () => 0.9999).minute).toBe(22 * 60 - 1);
  });

  it('picks from what is left of the window, or skips the day once it has passed', () => {
    expect(planReminder(TODAY, 20 * 60, 13, 22, () => 0).minute).toBe(20 * 60);
    expect(planReminder(TODAY, 22 * 60, 13, 22).minute).toBe(-1);
  });

  it('writes a message that fits the situation', () => {
    const base = { day: TODAY, goal: 10, met: false, freezes: 0 };
    expect(reminderMessage({ ...base, cards: 0, streak: 5 }, 3, () => 0).title).toContain('5-day streak');
    expect(reminderMessage({ ...base, cards: 7, streak: 5 }, 3, () => 0).title).toContain('3 to go');
    expect(reminderMessage({ ...base, cards: 0, streak: 0 }, 0, () => 0).body).toContain('start a new streak');
  });

  it('validates settings', () => {
    const ok = { dailyGoal: 10, timezone: 'Asia/Tehran', reminders: { enabled: true, startHour: 13, endHour: 22 } };
    expect(SettingsSchema.safeParse(ok).success).toBe(true);
    expect(SettingsSchema.safeParse({ ...ok, timezone: 'Mars/Olympus' }).success).toBe(false);
    expect(SettingsSchema.safeParse({ ...ok, reminders: { enabled: true, startHour: 20, endHour: 13 } }).success).toBe(
      false,
    );
  });
});
