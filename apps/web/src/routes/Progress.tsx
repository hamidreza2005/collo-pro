import {
  type CalendarDay,
  type DayStatus,
  FREEZE_EVERY,
  MAX_FREEZES,
  type ProgressResponse,
  type Settings,
  type SettingsResponse,
} from '@collo-pro/core';
import { motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { api } from '../api.ts';
import { setSecret } from '../auth.ts';
import { Button, ErrorNotice, Loading, ProgressBar, Ticker } from '../components/ui.tsx';
import { riseItem, SPRING_POP, staggerList } from '../lib/motion.ts';
import { currentSubscription, disablePush, enablePush, pushSupport } from '../lib/push.ts';
import { refreshToday, setToday, useToday } from '../lib/today.ts';
import { useAsync } from '../lib/useAsync.ts';

const card = 'rounded-2xl border border-stone-200 bg-white p-5 sm:p-6 dark:border-stone-800 dark:bg-stone-900';

export function Progress() {
  const [state, reload] = useAsync(async () => {
    const [progress, settings] = await Promise.all([api.progress(), api.settings()]);
    setToday(progress.today);
    return { progress, settings };
  }, []);

  if (state.status === 'loading') return <Loading />;
  if (state.status === 'error') return <ErrorNotice error={state.error} onRetry={reload} />;
  return <ProgressView progress={state.data.progress} initialSettings={state.data.settings} />;
}

function ProgressView({
  progress,
  initialSettings,
}: {
  progress: ProgressResponse;
  initialSettings: SettingsResponse;
}) {
  // The store has the freshest numbers (it updates after every card); the response is the fallback.
  const today = useToday() ?? progress.today;
  const left = Math.max(0, today.goal - today.cards);

  return (
    <motion.div variants={staggerList(0.06)} initial="initial" animate="animate" className="space-y-4">
      <motion.section variants={riseItem} className={`${card} flex flex-wrap items-center gap-x-8 gap-y-5`}>
        <div className="flex items-center gap-3">
          <motion.span
            initial={{ scale: 0.5, rotate: -10 }}
            animate={{ scale: 1, rotate: 0 }}
            transition={SPRING_POP}
            className={`text-5xl ${today.streak === 0 ? 'opacity-30 grayscale' : ''}`}
            aria-hidden="true"
          >
            🔥
          </motion.span>
          <div>
            <p className="text-4xl leading-none font-bold tabular-nums">
              <Ticker value={today.streak} />
            </p>
            <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">day streak</p>
          </div>
        </div>
        <div className="min-w-48 flex-1 space-y-2">
          <p className="flex items-baseline justify-between text-sm">
            <span className="font-medium">Today</span>
            <span className="tabular-nums text-stone-600 dark:text-stone-400">
              {today.cards} / {today.goal} words
            </span>
          </p>
          <ProgressBar value={today.cards / today.goal} className={today.met ? 'bg-emerald-500' : 'bg-indigo-500'} />
          <p className="text-sm text-stone-600 dark:text-stone-400">
            {today.met
              ? 'Goal done for today. Nice work!'
              : today.streak > 0
                ? `${left} more to make it ${today.streak + 1} days.`
                : `${left} more to start a streak.`}
          </p>
        </div>
      </motion.section>

      <motion.section variants={riseItem} className="grid grid-cols-3 gap-3">
        <Stat label="Longest streak" value={`${progress.longest} d`} />
        <Stat label="Words practised" value={String(progress.totalCards)} />
        <Stat
          label="Streak freezes"
          value={`${'❄️'.repeat(today.freezes)}${today.freezes === 0 ? '0' : ''}`}
          hint={`You earn one every ${FREEZE_EVERY} goal days in a row (up to ${MAX_FREEZES}). It saves your streak if you miss a day.`}
        />
      </motion.section>

      <motion.section variants={riseItem} className={card}>
        <h2 className="font-semibold">Last 6 months</h2>
        <Heatmap days={progress.calendar} />
      </motion.section>

      <motion.section variants={riseItem} className={card}>
        <SettingsPanel initial={initialSettings} />
      </motion.section>

      {/* The header's Lock button is hidden on phones to make room for the tabs. */}
      <motion.div variants={riseItem} className="flex justify-center sm:hidden">
        <Button variant="ghost" onClick={() => setSecret(null)} title="Forget the secret on this device">
          Lock this device
        </Button>
      </motion.div>
    </motion.div>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div
      className="rounded-xl border border-stone-200 bg-white p-3 sm:p-4 dark:border-stone-800 dark:bg-stone-900"
      title={hint}
    >
      <p className="truncate text-lg font-semibold tabular-nums sm:text-xl">{value}</p>
      <p className="text-xs text-stone-500 sm:text-sm dark:text-stone-400">{label}</p>
    </div>
  );
}

// One hue, light to dark, for how much was done; freezes get a striped texture so they don't rely on color.
const CELL: Record<DayStatus, string> = {
  none: 'bg-stone-200 dark:bg-stone-800',
  partial: 'bg-indigo-200 dark:bg-indigo-900',
  met: 'bg-indigo-600 dark:bg-indigo-400',
  frozen: 'frozen-cell',
};
const LABEL: Record<DayStatus, string> = {
  none: 'no practice',
  partial: 'some practice',
  met: 'goal met',
  frozen: 'freeze used',
};

const dateFormat = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
});
const fmt = (day: string) => dateFormat.format(new Date(`${day}T00:00:00Z`));

function Heatmap({ days }: { days: CalendarDay[] }) {
  const [active, setActive] = useState<CalendarDay | null>(null);
  // Columns are weeks starting on Monday; pad the first week so weekdays line up in rows.
  const first = days[0];
  const lead = first ? (new Date(`${first.day}T00:00:00Z`).getUTCDay() + 6) % 7 : 0;
  const cells: (CalendarDay | null)[] = [...Array<null>(lead).fill(null), ...days];
  const weeks = Math.ceil(cells.length / 7);
  const shown = active ?? days.at(-1);

  return (
    <div className="mt-3 space-y-3">
      <p className="h-5 text-sm text-stone-600 dark:text-stone-400" aria-live="polite">
        {shown && (
          <>
            <span className="font-medium text-stone-800 dark:text-stone-200">{fmt(shown.day)}</span> · {shown.cards}{' '}
            word
            {shown.cards === 1 ? '' : 's'} · {LABEL[shown.status]}
          </>
        )}
      </p>
      <div
        className="grid grid-flow-col gap-[3px]"
        style={{
          gridTemplateRows: 'repeat(7, minmax(0, 1fr))',
          gridTemplateColumns: `repeat(${weeks}, minmax(0, 1fr))`,
        }}
      >
        {cells.map((d, i) =>
          d ? (
            <button
              type="button"
              key={d.day}
              aria-label={`${fmt(d.day)}: ${d.cards} words, ${LABEL[d.status]}`}
              onMouseEnter={() => setActive(d)}
              onFocus={() => setActive(d)}
              onClick={() => setActive(d)}
              className={`aspect-square w-full rounded-[3px] outline-offset-1 focus-visible:outline-2 focus-visible:outline-indigo-500 ${CELL[d.status]} ${
                active?.day === d.day ? 'ring-2 ring-stone-900 dark:ring-white' : ''
              }`}
            />
          ) : (
            // biome-ignore lint/suspicious/noArrayIndexKey: fixed padding cells
            <span key={`pad-${i}`} />
          ),
        )}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-stone-600 dark:text-stone-400">
        {(['none', 'partial', 'met', 'frozen'] as const).map((s) => (
          <span key={s} className="flex items-center gap-1.5">
            <span className={`inline-block size-3 rounded-[3px] ${CELL[s]}`} aria-hidden="true" />
            {LABEL[s]}
          </span>
        ))}
      </div>
    </div>
  );
}

const HOURS = Array.from({ length: 25 }, (_, h) => h);
const hourLabel = (h: number) =>
  h === 0 || h === 24 ? 'midnight' : h === 12 ? 'noon' : h < 12 ? `${h} am` : `${h - 12} pm`;

function SettingsPanel({ initial }: { initial: SettingsResponse }) {
  const browserTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const [settings, setSettings] = useState<Settings>(initial.settings);
  const [devices, setDevices] = useState(initial.devices);
  const [subscribed, setSubscribed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const support = pushSupport();

  useEffect(() => {
    currentSubscription().then(
      (s) => setSubscribed(!!s),
      () => {},
    );
  }, []);

  // The server needs the learner's timezone for the day boundary and reminder time; keep it in step.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs once on mount
  useEffect(() => {
    if (browserTz && initial.settings.timezone !== browserTz) save({ ...initial.settings, timezone: browserTz }, true);
  }, []);

  async function save(next: Settings, quiet = false) {
    setSettings(next);
    try {
      const res = await api.saveSettings(next);
      setSettings(res.settings);
      setDevices(res.devices);
      if (!quiet) setMessage({ tone: 'ok', text: 'Saved.' });
      // A new goal changes today's numbers in the header and above.
      if (next.dailyGoal !== settings.dailyGoal) refreshToday();
    } catch (err) {
      setMessage({ tone: 'error', text: (err as Error).message });
    }
  }

  async function run(action: () => Promise<string>) {
    setBusy(true);
    setMessage(null);
    try {
      setMessage({ tone: 'ok', text: await action() });
    } catch (err) {
      setMessage({ tone: 'error', text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  }

  const turnOn = () =>
    run(async () => {
      const res = await enablePush();
      setDevices(res.devices);
      setSubscribed(true);
      const next = {
        ...settings,
        timezone: browserTz || settings.timezone,
        reminders: { ...settings.reminders, enabled: true },
      };
      await save(next, true);
      return `Reminders are on. You'll get one a day, at a random time between ${hourLabel(next.reminders.startHour)} and ${hourLabel(next.reminders.endHour)}.`;
    });

  const turnOff = () =>
    run(async () => {
      const res = await disablePush();
      if (res) setDevices(res.devices);
      setSubscribed(false);
      await save({ ...settings, reminders: { ...settings.reminders, enabled: false } }, true);
      return 'Reminders are off.';
    });

  const test = () =>
    run(async () => {
      const r = await api.testPush();
      if (r.sent === 0) throw new Error('No device got it. Try turning reminders off and on again.');
      return `Sent to ${r.sent} device${r.sent === 1 ? '' : 's'}. It can take a few seconds to show up.`;
    });

  const on = settings.reminders.enabled && subscribed;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-semibold">Daily goal</h2>
        <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">
          Words to practise each day. Reviews, warm-up cards and speaking drills all count.
        </p>
        <div className="mt-3 flex items-center gap-2">
          {[5, 10, 15, 20].map((g) => (
            <Button
              key={g}
              variant={settings.dailyGoal === g ? 'primary' : 'secondary'}
              onClick={() => save({ ...settings, dailyGoal: g })}
              aria-pressed={settings.dailyGoal === g}
              className="min-w-12"
            >
              {g}
            </Button>
          ))}
        </div>
      </div>

      <div>
        <h2 className="font-semibold">Daily reminder</h2>
        <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">
          One notification a day at a random time in this window. It's skipped if you already reached your goal.
        </p>

        {!initial.remindersAvailable ? (
          <p className="mt-3 text-sm text-amber-700 dark:text-amber-400">
            Reminders need the Cloudflare deployment (it runs a scheduled check every 15 minutes).
          </p>
        ) : support === 'needs-install' ? (
          <p className="mt-3 text-sm text-amber-700 dark:text-amber-400">
            On iPhone and iPad, add collo-pro to your Home Screen first (Share → Add to Home Screen), then open it from
            there to turn on reminders.
          </p>
        ) : support === 'unsupported' ? (
          <p className="mt-3 text-sm text-amber-700 dark:text-amber-400">This browser can't receive notifications.</p>
        ) : (
          <div className="mt-3 space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span>Between</span>
              <HourSelect
                label="Window start"
                value={settings.reminders.startHour}
                options={HOURS.filter((h) => h < settings.reminders.endHour)}
                onChange={(h) => save({ ...settings, reminders: { ...settings.reminders, startHour: h } })}
              />
              <span>and</span>
              <HourSelect
                label="Window end"
                value={settings.reminders.endHour}
                options={HOURS.filter((h) => h > settings.reminders.startHour)}
                onChange={(h) => save({ ...settings, reminders: { ...settings.reminders, endHour: h } })}
              />
            </div>
            <div className="flex flex-wrap gap-2">
              {on ? (
                <>
                  <Button variant="secondary" disabled={busy} onClick={test}>
                    Send a test
                  </Button>
                  <Button variant="ghost" disabled={busy} onClick={turnOff}>
                    Turn off
                  </Button>
                </>
              ) : (
                <Button disabled={busy} onClick={turnOn}>
                  Turn on reminders
                </Button>
              )}
            </div>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              Time zone: {settings.timezone}
              {devices > 0 && ` · ${devices} device${devices === 1 ? '' : 's'} subscribed`}
            </p>
          </div>
        )}
      </div>

      {message && (
        <p
          role="status"
          className={`text-sm ${message.tone === 'ok' ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}`}
        >
          {message.text}
        </p>
      )}
    </div>
  );
}

function HourSelect({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: number;
  options: number[];
  onChange: (h: number) => void;
}) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="rounded-lg border border-stone-300 bg-white px-2 py-1.5 dark:border-stone-700 dark:bg-stone-900"
    >
      {options.map((h) => (
        <option key={h} value={h}>
          {hourLabel(h)}
        </option>
      ))}
    </select>
  );
}
