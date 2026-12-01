import {
  type CardRepo,
  computeStreak,
  DEFAULT_SETTINGS,
  localClock,
  type ProgressRepo,
  planReminder,
  type ReminderPlan,
  reminderMessage,
  type Settings,
  SettingsSchema,
  type StreakSummary,
  todayOf,
} from '@collo-pro/core';
import { generateVapidKeys, type PushPayload, type PushResult, sendPush, type VapidKeys } from './webpush.ts';

export const KEYS = { settings: 'settings', vapid: 'vapid', reminderPlan: 'reminder_plan' } as const;

export async function loadSettings(progress: ProgressRepo): Promise<Settings> {
  const stored = await progress.getValue<Partial<Settings>>(KEYS.settings);
  const merged = {
    ...DEFAULT_SETTINGS,
    ...stored,
    reminders: { ...DEFAULT_SETTINGS.reminders, ...stored?.reminders },
  };
  const parsed = SettingsSchema.safeParse(merged);
  return parsed.success ? parsed.data : DEFAULT_SETTINGS;
}

export async function summarize(progress: ProgressRepo, today: string, goal: number): Promise<StreakSummary> {
  return computeStreak(await progress.activityByDay(), today, goal);
}

/** Creates the VAPID key pair on first use and keeps it in the database, so there is nothing to configure. */
export async function getVapidKeys(progress: ProgressRepo, origin: string): Promise<VapidKeys> {
  const existing = await progress.getValue<VapidKeys>(KEYS.vapid);
  if (existing) return existing;
  const keys = await generateVapidKeys(origin);
  await progress.setValue(KEYS.vapid, keys);
  return keys;
}

export interface SendSummary {
  sent: number;
  gone: number;
  failed: number;
}

/** Sends to every subscribed device and drops the ones the push service says are gone. */
export async function sendToAll(
  progress: ProgressRepo,
  keys: VapidKeys,
  payload: PushPayload,
  fetcher?: typeof fetch,
): Promise<SendSummary> {
  const subs = await progress.listSubscriptions();
  const results = await Promise.all(
    subs.map(async (sub): Promise<PushResult> => {
      try {
        const result = await sendPush(sub, payload, keys, fetcher);
        if (result === 'gone') await progress.removeSubscription(sub.endpoint);
        return result;
      } catch (err) {
        console.error('push failed', err);
        return 'failed';
      }
    }),
  );
  return {
    sent: results.filter((r) => r === 'sent').length,
    gone: results.filter((r) => r === 'gone').length,
    failed: results.filter((r) => r === 'failed').length,
  };
}

export type TickResult =
  | 'disabled'
  | 'no_subscriptions'
  | 'no_keys'
  | 'skipped_today'
  | 'waiting'
  | 'already_sent'
  | 'goal_met'
  | 'sent';

/**
 * Runs on a schedule (every 15 minutes). Each local day gets one reminder at a random minute inside the
 * learner's window. It is skipped when the daily goal is already done.
 */
export async function runReminderTick(deps: {
  repo: CardRepo;
  progress: ProgressRepo;
  now?: Date;
  random?: () => number;
  fetcher?: typeof fetch;
}): Promise<TickResult> {
  const { repo, progress, now = new Date(), random } = deps;
  const settings = await loadSettings(progress);
  if (!settings.reminders.enabled) return 'disabled';
  if ((await progress.listSubscriptions()).length === 0) return 'no_subscriptions';
  const keys = await progress.getValue<VapidKeys>(KEYS.vapid);
  if (!keys) return 'no_keys';

  const clock = localClock(now, settings.timezone);
  let plan = await progress.getValue<ReminderPlan>(KEYS.reminderPlan);
  if (!plan || plan.day !== clock.day) {
    plan = planReminder(clock.day, clock.minute, settings.reminders.startHour, settings.reminders.endHour, random);
    await progress.setValue(KEYS.reminderPlan, plan);
  }
  if (plan.minute < 0) return 'skipped_today';
  if (plan.sent) return 'already_sent';
  if (clock.minute < plan.minute) return 'waiting';

  // Marked first: a failed send loses one reminder, which is better than sending it again every 15 minutes.
  await progress.setValue(KEYS.reminderPlan, { ...plan, sent: true });
  const summary = await summarize(progress, clock.day, settings.dailyGoal);
  if (summary.met) return 'goal_met';

  const due = (await repo.due(clock.day)).length;
  const message = reminderMessage(todayOf(summary), due, random);
  await sendToAll(progress, keys, { ...message, url: '/', tag: 'daily-reminder' }, deps.fetcher);
  return 'sent';
}
