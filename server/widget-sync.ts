/**
 * Widget sync: the phone posts a small daily summary, the home-screen widget
 * reads it. One record per random widget id; only the phone that created a
 * record (holding its secret) can overwrite it.
 *
 * No React Native imports: this file runs in a Vercel function and in Jest.
 */

export interface WidgetSnapshot {
  v: 1;
  /** Phone-local calendar day the numbers are for, YYYY-MM-DD */
  day: string;
  kcalEaten: number;
  kcalGoal: number;
  proteinEaten: number;
  proteinGoal: number;
  entries: number;
  streak: number;
  /** Streak counts yesterday but nothing is logged yet today */
  streakAtRisk: boolean;
  weighedToday: boolean;
  nudge: { title: string; body: string };
  /** ms since epoch, set by the phone */
  updatedAt: number;
}

export interface KeyValueStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSeconds: number): Promise<void>;
}

interface StoredRecord {
  secretHash: string;
  snapshot: WidgetSnapshot;
  receivedAt: number;
}

export const WIDGET_ID_RE = /^[a-f0-9]{32}$/;
const SECRET_RE = /^[a-f0-9]{64}$/;
/** Records expire if the phone stops syncing */
export const RECORD_TTL_SECONDS = 14 * 24 * 3600;
const MAX_BODY_BYTES = 4096;

const isInt = (v: unknown, max: number) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max;
const isText = (v: unknown, max: number) => typeof v === 'string' && v.length <= max;

/** Strict shape check: only these fields, sane ranges, short strings. Returns a clean copy or null. */
export function validateSnapshot(input: unknown): WidgetSnapshot | null {
  if (!input || typeof input !== 'object') return null;
  const s = input as Record<string, any>;
  if (s.v !== 1) return null;
  if (typeof s.day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s.day)) return null;
  for (const k of ['kcalEaten', 'kcalGoal'] as const) if (!isInt(s[k], 20000)) return null;
  for (const k of ['proteinEaten', 'proteinGoal'] as const) if (!isInt(s[k], 2000)) return null;
  if (!isInt(s.entries, 500) || !isInt(s.streak, 10000)) return null;
  if (typeof s.streakAtRisk !== 'boolean' || typeof s.weighedToday !== 'boolean') return null;
  if (!s.nudge || !isText(s.nudge.title, 80) || !isText(s.nudge.body, 240)) return null;
  if (!isInt(s.updatedAt, 1e14)) return null;
  return {
    v: 1,
    day: s.day,
    kcalEaten: Math.round(s.kcalEaten),
    kcalGoal: Math.round(s.kcalGoal),
    proteinEaten: Math.round(s.proteinEaten),
    proteinGoal: Math.round(s.proteinGoal),
    entries: Math.round(s.entries),
    streak: Math.round(s.streak),
    streakAtRisk: s.streakAtRisk,
    weighedToday: s.weighedToday,
    nudge: { title: s.nudge.title, body: s.nudge.body },
    updatedAt: Math.round(s.updatedAt),
  };
}

async function sha256Hex(text: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });

const keyOf = (id: string) => `widget:${id}`;

/**
 * GET ?id=…  →  {synced: true, ...snapshot, receivedAt} or {synced: false, reason}.
 * "Not synced yet" is a 200: iOS refuses a widget whose request gets a 4xx at install.
 */
export async function handleGet(request: Request, store: KeyValueStore | null): Promise<Response> {
  const id = new URL(request.url).searchParams.get('id') ?? '';
  if (!WIDGET_ID_RE.test(id)) return json(400, { error: 'bad-id' });
  if (!store) return json(200, { synced: false, reason: 'storage-not-configured' });
  const raw = await store.get(keyOf(id));
  if (!raw) return json(200, { synced: false, reason: 'not-synced-yet' });
  const record = JSON.parse(raw) as StoredRecord;
  return json(200, { synced: true, ...record.snapshot, receivedAt: record.receivedAt });
}

/** POST {id, secret, snapshot}  →  store it. The first write claims the id. */
export async function handlePost(request: Request, store: KeyValueStore | null, now = Date.now()): Promise<Response> {
  if (!store) return json(503, { error: 'storage-not-configured' });
  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) return json(413, { error: 'too-large' });
  let body: any;
  try {
    body = JSON.parse(text);
  } catch {
    return json(400, { error: 'bad-json' });
  }
  if (!WIDGET_ID_RE.test(body?.id ?? '') || !SECRET_RE.test(body?.secret ?? '')) return json(400, { error: 'bad-credentials' });
  const snapshot = validateSnapshot(body.snapshot);
  if (!snapshot) return json(400, { error: 'bad-snapshot' });

  const secretHash = await sha256Hex(body.secret);
  const existing = await store.get(keyOf(body.id));
  if (existing && (JSON.parse(existing) as StoredRecord).secretHash !== secretHash) return json(403, { error: 'forbidden' });

  const record: StoredRecord = { secretHash, snapshot, receivedAt: now };
  await store.set(keyOf(body.id), JSON.stringify(record), RECORD_TTL_SECONDS);
  return json(200, { ok: true });
}

/** Upstash Redis over its REST API (what Vercel's Redis integration provides). */
export function upstashStore(env: Record<string, string | undefined>): KeyValueStore | null {
  const url = env.KV_REST_API_URL ?? env.UPSTASH_REDIS_REST_URL;
  const token = env.KV_REST_API_TOKEN ?? env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;
  const command = async (args: (string | number)[]) => {
    const r = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
    });
    if (!r.ok) throw new Error(`storage ${r.status}`);
    return ((await r.json()) as { result: unknown }).result;
  };
  return {
    get: async (key) => ((await command(['GET', key])) as string | null) ?? null,
    set: async (key, value, ttl) => {
      await command(['SET', key, value, 'EX', ttl]);
    },
  };
}
