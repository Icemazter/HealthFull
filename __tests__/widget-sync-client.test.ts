import AsyncStorage from '@react-native-async-storage/async-storage';
import { validateSnapshot } from '@/server/widget-sync';
import { storage, STORAGE_KEYS } from '@/utils/storage';
import { enableWidgetSync, syncWidgetNow, WIDGET_SYNC_KEY, WidgetSyncState } from '@/utils/widget-sync';

const NOW = new Date(2026, 11, 16, 13, 0).getTime();
const okFetch = () => jest.fn(async () => new Response('{"ok":true}', { status: 200 })) as unknown as jest.Mock & typeof fetch;

beforeEach(async () => {
  await AsyncStorage.clear();
  await storage.set(STORAGE_KEYS.MACRO_GOALS, { calories: '2200', protein: '160' });
  await storage.set(STORAGE_KEYS.FOOD_ENTRIES, [
    { id: '1', name: 'Secret snack', calories: 640, protein: 40, carbs: 0, fat: 0, timestamp: NOW - 3600e3 },
  ]);
  await storage.set(STORAGE_KEYS.WEIGHT_HISTORY, [{ date: 'x', weight: '81.6', timestamp: NOW - 5 * 3600e3 }]);
});

describe('widget sync (phone side)', () => {
  it('sends nothing while sync is off', async () => {
    const f = okFetch();
    expect(await syncWidgetNow({ fetchImpl: f, now: NOW })).toBeNull();
    expect(f).not.toHaveBeenCalled();
  });

  it('posts a valid summary with no food names or weight, then skips unchanged data', async () => {
    await storage.set(WIDGET_SYNC_KEY, { enabled: true, id: 'a'.repeat(32), secret: 'b'.repeat(64) });
    const f = okFetch();
    const state = await syncWidgetNow({ fetchImpl: f, now: NOW });
    expect(f).toHaveBeenCalledTimes(1);
    const body = JSON.parse((f.mock.calls[0] as any)[1].body);
    expect(validateSnapshot(body.snapshot)).toEqual(body.snapshot);
    expect(body.snapshot).toMatchObject({ day: '2026-12-16', kcalEaten: 640, kcalGoal: 2200, proteinEaten: 40, proteinGoal: 160, weighedToday: true });
    expect(JSON.stringify(body)).not.toMatch(/Secret snack|81\.6/);
    expect(state?.lastSentAt).toBe(NOW);

    await syncWidgetNow({ fetchImpl: f, now: NOW + 60e3 });
    expect(f).toHaveBeenCalledTimes(1); // same summary, sent a minute ago

    await storage.set(STORAGE_KEYS.FOOD_ENTRIES, [
      ...((await storage.get<any[]>(STORAGE_KEYS.FOOD_ENTRIES)) ?? []),
      { id: '2', name: 'x', calories: 100, protein: 10, carbs: 0, fat: 0, timestamp: NOW },
    ]);
    await syncWidgetNow({ fetchImpl: f, now: NOW + 120e3 });
    expect(f).toHaveBeenCalledTimes(2);
  });

  it('records why a send failed and retries next time', async () => {
    await storage.set(WIDGET_SYNC_KEY, { enabled: true, id: 'a'.repeat(32), secret: 'b'.repeat(64) });
    const down = jest.fn(async () => new Response('{}', { status: 503 })) as unknown as typeof fetch;
    expect((await syncWidgetNow({ fetchImpl: down, now: NOW }))?.lastError).toBe('storage-not-configured');
    const offline = jest.fn(async () => { throw new Error('offline'); }) as unknown as typeof fetch;
    expect((await syncWidgetNow({ fetchImpl: offline, now: NOW }))?.lastError).toBe('network');
    const f = okFetch();
    const state = await syncWidgetNow({ fetchImpl: f, now: NOW });
    expect(f).toHaveBeenCalledTimes(1);
    expect(state?.lastError).toBeUndefined();
  });

  it('keeps the same widget code when turned off and on again', async () => {
    global.fetch = okFetch();
    const first = (await enableWidgetSync()) as WidgetSyncState;
    expect(first.id).toMatch(/^[a-f0-9]{32}$/);
    expect(first.secret).toMatch(/^[a-f0-9]{64}$/);
    await storage.set(WIDGET_SYNC_KEY, { ...first, enabled: false });
    const again = (await enableWidgetSync()) as WidgetSyncState;
    expect(again.id).toBe(first.id);
  });
});
