import { hevyService, HevyApiWorkout, mergeSessions, toSession } from '@/utils/hevy';

const workout = (n: number): HevyApiWorkout => ({
  id: `w${n}`,
  start_time: new Date(Date.UTC(2026, 0, n, 17)).toISOString(),
  end_time: new Date(Date.UTC(2026, 0, n, 18)).toISOString(),
  description: '',
  exercises: [{ title: 'Bench Press (Barbell)', sets: [{ weight_kg: 80, reps: 5 }, { weight_kg: null, reps: 12 }] }],
});

/** A stand-in for the API: 25 workouts, newest first, rejecting what the real one rejects. */
const all = Array.from({ length: 25 }, (_, i) => workout(25 - i));
const calls: string[] = [];
beforeEach(() => {
  calls.length = 0;
  hevyService.setApiKey('key');
  global.fetch = jest.fn(async (url: string, init: RequestInit) => {
    calls.push(url);
    const q = new URL(url).searchParams;
    const page = Number(q.get('page'));
    const size = Number(q.get('pageSize'));
    if ((init.headers as Record<string, string>)['api-key'] !== 'key') return { ok: false, status: 401 };
    if (!(page >= 1) || !(size >= 1 && size <= 10)) return { ok: false, status: 400 };
    return { ok: true, json: async () => ({ page, page_count: Math.ceil(all.length / size), workouts: all.slice((page - 1) * size, page * size) }) };
  }) as unknown as typeof fetch;
});

test('maps the API fields; sets without weight count as 0 kg', () => {
  expect(toSession(workout(3))).toEqual({
    id: 'w3',
    startTime: Date.UTC(2026, 0, 3, 17),
    endTime: Date.UTC(2026, 0, 3, 18),
    exercises: [{ name: 'Bench Press (Barbell)', sets: [{ reps: 5, weight: 80, weightUnit: 'kg' }, { reps: 12, weight: 0, weightUnit: 'kg' }] }],
    notes: undefined,
    sourceApp: 'hevy',
  });
});

test('first sync reads every page', async () => {
  expect((await hevyService.getLatest()).map((w) => w.id)).toEqual(all.map((w) => w.id));
  expect(calls).toHaveLength(3);
});

test('later syncs stop at the first page with nothing new', async () => {
  const known = new Set(all.slice(1).map((w) => w.id));
  expect((await hevyService.getLatest(known))[0].id).toBe('w25');
  expect(calls).toHaveLength(2);
});

test('syncing the same workouts again adds no duplicates', () => {
  const s = [1, 2, 3].map((n) => toSession(workout(n)));
  expect(mergeSessions([...s, ...s], s).map((w) => w.id)).toEqual(['w3', 'w2', 'w1']);
});

test('a wrong key is reported as invalid and does not replace the current one', async () => {
  expect(await hevyService.validateApiKey('nope')).toBe(false);
  expect(await hevyService.validateApiKey('key')).toBe(true);
  expect(await hevyService.getLatest()).toHaveLength(25);
});
