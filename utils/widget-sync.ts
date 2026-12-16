/**
 * Keeps the home-screen widget in step with the app: builds today's summary
 * (calories and protein, streak, the current nudge; never food names or
 * weight) and posts it to /api/widget when it changes.
 */
import type { WidgetSnapshot } from '@/server/widget-sync';
import { AppState, Platform } from 'react-native';
import { computeDailyStatus, DailyStatus, StatusFoodEntry, StatusWeightEntry } from './daily-status';
import { storage, STORAGE_KEYS, storageEvents } from './storage';

export const WIDGET_SYNC_KEY = 'widget_sync';
export const PRODUCTION_ORIGIN = 'https://health-full.vercel.app';

export interface WidgetSyncState {
  enabled: boolean;
  id: string;
  secret: string;
  lastSentAt?: number;
  lastHash?: string;
  /** Short reason the last attempt failed, cleared on success */
  lastError?: 'storage-not-configured' | 'storage-error' | 'forbidden' | 'network' | 'server';
  /** Non-secret detail for the settings card: storage env var names seen, or the error */
  lastErrorDetail?: string;
}

const hex = (bytes: number) => {
  const a = new Uint8Array(bytes);
  globalThis.crypto.getRandomValues(a);
  return Array.from(a, (b) => b.toString(16).padStart(2, '0')).join('');
};

/** 128-bit public widget id and a 256-bit secret only this phone knows. */
export const newWidgetCredentials = () => ({ id: hex(16), secret: hex(32) });

export function makeSnapshot(status: DailyStatus, now = Date.now()): WidgetSnapshot {
  const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
  const nonNeg = (n: number) => Math.max(0, Math.round(n));
  return {
    v: 1,
    day: status.dayKey,
    kcalEaten: nonNeg(status.kcal.eaten),
    kcalGoal: nonNeg(status.kcal.goal),
    proteinEaten: nonNeg(status.protein.eaten),
    proteinGoal: nonNeg(status.protein.goal),
    entries: status.entriesToday,
    streak: status.streak,
    streakAtRisk: status.streakAtRisk,
    weighedToday: status.weighedToday,
    nudge: { title: clip(status.nudge.title, 80), body: clip(status.nudge.body, 240) },
    updatedAt: now,
  };
}

/** What the widget would show, without the timestamp: unchanged hash → nothing to send. */
export const snapshotHash = (s: WidgetSnapshot) => JSON.stringify({ ...s, updatedAt: 0 });

export async function computeCurrentStatus(now = Date.now()): Promise<DailyStatus> {
  const [entries, weights, goals] = await Promise.all([
    storage.get<StatusFoodEntry[]>(STORAGE_KEYS.FOOD_ENTRIES, []),
    storage.get<StatusWeightEntry[]>(STORAGE_KEYS.WEIGHT_HISTORY, []),
    storage.get<{ calories?: number | string; protein?: number | string }>(STORAGE_KEYS.MACRO_GOALS, {}),
  ]);
  return computeDailyStatus(entries ?? [], weights ?? [], {
    calories: Number(goals?.calories) || 2000,
    protein: Number(goals?.protein) || 150,
  }, now);
}

const endpoint = () => (Platform.OS === 'web' ? '' : PRODUCTION_ORIGIN) + '/api/widget';

/**
 * Send the current summary if sync is on and it changed (or the last send was
 * over an hour ago, so the widget can tell the data is live).
 */
export async function syncWidgetNow(
  opts: { force?: boolean; now?: number; fetchImpl?: typeof fetch } = {},
): Promise<WidgetSyncState | null> {
  const state = await storage.get<WidgetSyncState | null>(WIDGET_SYNC_KEY, null);
  if (!state?.enabled) return state;
  const now = opts.now ?? Date.now();
  const snapshot = makeSnapshot(await computeCurrentStatus(now), now);
  const hash = snapshotHash(snapshot);
  const fresh = state.lastSentAt && now - state.lastSentAt < 60 * 60 * 1000;
  if (!opts.force && hash === state.lastHash && fresh && !state.lastError) return state;

  let next: WidgetSyncState;
  try {
    const res = await (opts.fetchImpl ?? fetch)(endpoint(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: state.id, secret: state.secret, snapshot }),
    });
    const info = res.ok ? null : await res.json().catch(() => null);
    if (res.ok) next = { ...state, lastSentAt: now, lastHash: hash, lastError: undefined, lastErrorDetail: undefined };
    else if (res.status === 503)
      next = { ...state, lastError: 'storage-not-configured', lastErrorDetail: Array.isArray(info?.seen) ? info.seen.join(', ') : undefined };
    else if (res.status === 403) next = { ...state, lastError: 'forbidden', lastErrorDetail: undefined };
    else if (info?.error === 'storage-error') next = { ...state, lastError: 'storage-error', lastErrorDetail: String(info.detail ?? '') };
    else next = { ...state, lastError: 'server', lastErrorDetail: `HTTP ${res.status}` };
  } catch {
    next = { ...state, lastError: 'network' };
  }
  // Re-read so a toggle made meanwhile isn't overwritten
  const latest = await storage.get<WidgetSyncState | null>(WIDGET_SYNC_KEY, null);
  if (!latest?.enabled || latest.id !== state.id) return latest;
  await storage.set(WIDGET_SYNC_KEY, next);
  return next;
}

export async function enableWidgetSync(): Promise<WidgetSyncState | null> {
  const existing = await storage.get<WidgetSyncState | null>(WIDGET_SYNC_KEY, null);
  const creds = existing?.id && existing?.secret ? { id: existing.id, secret: existing.secret } : newWidgetCredentials();
  await storage.set(WIDGET_SYNC_KEY, { ...existing, ...creds, enabled: true, lastHash: undefined });
  return syncWidgetNow({ force: true });
}

export async function disableWidgetSync() {
  const existing = await storage.get<WidgetSyncState | null>(WIDGET_SYNC_KEY, null);
  if (existing) await storage.set(WIDGET_SYNC_KEY, { ...existing, enabled: false });
}

/** Watch the data the summary depends on, and the app coming to the foreground. */
export function startWidgetSync(): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const schedule = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => void syncWidgetNow(), 1500);
  };
  const subs = [STORAGE_KEYS.FOOD_ENTRIES, STORAGE_KEYS.WEIGHT_HISTORY, STORAGE_KEYS.MACRO_GOALS].map((k) =>
    storageEvents.subscribe(k, schedule),
  );
  const appState = AppState.addEventListener('change', (s) => s === 'active' && schedule());
  schedule();
  return () => {
    if (timer) clearTimeout(timer);
    subs.forEach((u) => u());
    appState.remove();
  };
}
