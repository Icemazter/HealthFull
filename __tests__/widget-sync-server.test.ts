/**
 * @jest-environment node
 */
import { handleGet, handlePost, KeyValueStore, validateSnapshot, WidgetSnapshot } from '../server/widget-sync';

const memoryStore = (): KeyValueStore & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return { data, get: async (k) => data.get(k) ?? null, set: async (k, v) => void data.set(k, v) };
};

const ID = 'a'.repeat(32);
const SECRET = 'b'.repeat(64);
const snapshot: WidgetSnapshot = {
  v: 1, day: '2026-12-16', kcalEaten: 1240, kcalGoal: 2200, proteinEaten: 90, proteinGoal: 160,
  entries: 3, streak: 5, streakAtRisk: false, weighedToday: true,
  nudge: { title: '70 g protein to go', body: 'Pick something protein-dense.' }, updatedAt: 1797400000000,
};
const post = (body: unknown) => new Request('https://x/api/widget', { method: 'POST', body: JSON.stringify(body) });
const get = (id: string) => new Request(`https://x/api/widget?id=${id}`);

describe('widget sync server', () => {
  it('stores a snapshot and serves it back', async () => {
    const store = memoryStore();
    expect(await (await handleGet(get(ID), store)).json()).toEqual({ synced: false, reason: 'not-synced-yet' });
    expect((await handlePost(post({ id: ID, secret: SECRET, snapshot }), store, 5)).status).toBe(200);
    const res = await handleGet(get(ID), store);
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(await res.json()).toEqual({ synced: true, ...snapshot, receivedAt: 5 });
    // the secret itself is never stored
    expect([...store.data.values()].join()).not.toContain(SECRET);
  });

  it('lets only the phone that claimed an id overwrite it', async () => {
    const store = memoryStore();
    await handlePost(post({ id: ID, secret: SECRET, snapshot }), store);
    const other = 'c'.repeat(64);
    expect((await handlePost(post({ id: ID, secret: other, snapshot: { ...snapshot, kcalEaten: 1 } }), store)).status).toBe(403);
    expect((await (await handleGet(get(ID), store)).json()).kcalEaten).toBe(1240);
  });

  it('rejects bad ids, extra fields and oversized values', async () => {
    const store = memoryStore();
    expect((await handleGet(get('../etc'), store)).status).toBe(400);
    expect((await handlePost(post({ id: 'short', secret: SECRET, snapshot }), store)).status).toBe(400);
    expect((await handlePost(post({ id: ID, secret: SECRET, snapshot: { ...snapshot, kcalEaten: -5 } }), store)).status).toBe(400);
    expect((await handlePost(post({ id: ID, secret: SECRET, snapshot: { ...snapshot, nudge: { title: 'x'.repeat(500), body: '' } } }), store)).status).toBe(400);
    expect(validateSnapshot({ ...snapshot, foods: ['secret stuff'] })).not.toHaveProperty('foods');
    const huge = new Request('https://x/api/widget', { method: 'POST', body: 'x'.repeat(5000) });
    expect((await handlePost(huge, store)).status).toBe(413);
  });

  it('says clearly when storage is not set up', async () => {
    const res = await handleGet(get(ID), null);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ synced: false, reason: 'storage-not-configured' });
    const post503 = await handlePost(post({ id: ID, secret: SECRET, snapshot }), null);
    expect(post503.status).toBe(503);
  });
});
