import { describe, expect, it } from 'vitest';
import { makeTestRepo } from './testing.ts';

describe('progress repo', () => {
  it('counts distinct cards per day with the lowest goal of the day', async () => {
    const { progress } = await makeTestRepo();
    await progress.logActivity({ cardId: 'a', kind: 'review', grade: 4, day: '2026-11-28', goal: 10 });
    await progress.logActivity({ cardId: 'a', kind: 'speak', day: '2026-11-28', goal: 10 });
    await progress.logActivity({ cardId: 'b', kind: 'warmup', day: '2026-11-28', goal: 5 });
    await progress.logActivity({ cardId: 'c', kind: 'review', grade: 0, day: '2026-11-29', goal: 10 });
    const days = (await progress.activityByDay()).sort((x, y) => x.day.localeCompare(y.day));
    expect(days).toEqual([
      { day: '2026-11-28', cards: 2, goal: 5 },
      { day: '2026-11-29', cards: 1, goal: 10 },
    ]);
    expect(await progress.cardsOnDay('2026-11-28')).toBe(2);
    expect(await progress.cardsOnDay('2026-11-01')).toBe(0);
    expect(await progress.totalCards()).toBe(3);
  });

  it('stores JSON values and push subscriptions', async () => {
    const { progress } = await makeTestRepo();
    expect(await progress.getValue('settings')).toBeNull();
    await progress.setValue('settings', { dailyGoal: 10 });
    await progress.setValue('settings', { dailyGoal: 12 });
    expect(await progress.getValue('settings')).toEqual({ dailyGoal: 12 });

    const sub = { endpoint: 'https://push.example/1', p256dh: 'k', auth: 'a' };
    await progress.addSubscription(sub);
    await progress.addSubscription({ ...sub, auth: 'b' });
    expect(await progress.listSubscriptions()).toEqual([{ ...sub, auth: 'b' }]);
    await progress.removeSubscription(sub.endpoint);
    expect(await progress.listSubscriptions()).toEqual([]);
  });
});
