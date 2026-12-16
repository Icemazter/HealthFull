import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform, Share } from 'react-native';
import { storage, STORAGE_KEYS } from './storage';

/**
 * Full-data backup and restore. Everything HealthFull keeps lives only on the
 * device (localStorage in the web app), so this is the only safety net if the
 * home-screen app is removed, the phone is replaced or storage is cleared.
 */

export const BACKUP_FORMAT = 'healthfull-backup';
export const BACKUP_VERSION = 1;
export const LAST_BACKUP_KEY = 'last_backup_at';

// Secrets stay on the device; transient keys are not worth restoring.
const EXCLUDED_KEYS = new Set<string>([
  STORAGE_KEYS.OPENAI_API_KEY,
  STORAGE_KEYS.GEMINI_API_KEY,
  STORAGE_KEYS.HEVY_API_KEY,
  'TEMP_SCANNED_INGREDIENT',
  LAST_BACKUP_KEY,
]);

export interface BackupFile {
  format: typeof BACKUP_FORMAT;
  version: number;
  exportedAt: string;
  data: Record<string, unknown>;
}

export interface BackupSummary {
  foodEntries: number;
  weighIns: number;
  workouts: number;
  recipes: number;
  firstDate: string | null;
}

const isWeb = Platform.OS === 'web';

async function collectData(): Promise<Record<string, unknown>> {
  const keys = (await AsyncStorage.getAllKeys()).filter((k) => !EXCLUDED_KEYS.has(k));
  const pairs = await AsyncStorage.multiGet(keys);
  const data: Record<string, unknown> = {};
  for (const [key, raw] of pairs) {
    if (raw == null) continue;
    try {
      data[key] = JSON.parse(raw);
    } catch {
      // Not JSON (shouldn't happen with our storage helper) - keep as string
      data[key] = raw;
    }
  }
  return data;
}

export function summarizeBackup(data: Record<string, unknown>): BackupSummary {
  const arr = (k: string) => (Array.isArray(data[k]) ? (data[k] as any[]) : []);
  const food = arr(STORAGE_KEYS.FOOD_ENTRIES);
  const stamps = [
    ...food,
    ...arr(STORAGE_KEYS.WEIGHT_HISTORY),
    ...arr(STORAGE_KEYS.WORKOUT_HISTORY),
  ]
    .map((e) => Number(e?.timestamp))
    .filter((t) => Number.isFinite(t) && t > 0);
  return {
    foodEntries: food.length,
    weighIns: arr(STORAGE_KEYS.WEIGHT_HISTORY).length,
    workouts: arr(STORAGE_KEYS.WORKOUT_HISTORY).length,
    recipes: arr(STORAGE_KEYS.RECIPES).length,
    firstDate: stamps.length ? new Date(Math.min(...stamps)).toLocaleDateString() : null,
  };
}

export async function buildBackup(): Promise<BackupFile> {
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    data: await collectData(),
  };
}

const backupFileName = () => {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `healthfull-backup-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.json`;
};

/**
 * Export a backup. On the web it opens the share sheet with a .json file when
 * the browser supports it (iOS: "Save to Files", AirDrop, Mail...), otherwise
 * downloads the file. Returns false if the user cancelled.
 */
export async function exportBackup(): Promise<boolean> {
  const backup = await buildBackup();
  const json = JSON.stringify(backup);
  const name = backupFileName();

  if (isWeb) {
    const file = new File([json], name, { type: 'application/json' });
    const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
    if (nav.share && nav.canShare?.({ files: [file] })) {
      try {
        await nav.share({ files: [file], title: 'HealthFull backup' });
      } catch (e: any) {
        if (e?.name === 'AbortError') return false;
        downloadFile(file);
      }
    } else {
      downloadFile(file);
    }
  } else {
    const res = await Share.share({ title: name, message: json });
    if (res.action === Share.dismissedAction) return false;
  }

  await storage.set(LAST_BACKUP_KEY, Date.now());
  return true;
}

function downloadFile(file: File) {
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function parseBackup(text: string): BackupFile {
  let parsed: any;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('This file is not valid JSON.');
  }
  if (!parsed || parsed.format !== BACKUP_FORMAT || typeof parsed.data !== 'object' || !parsed.data) {
    throw new Error('This is not a HealthFull backup file.');
  }
  if (Number(parsed.version) > BACKUP_VERSION) {
    throw new Error('This backup was made by a newer version of HealthFull.');
  }
  return parsed as BackupFile;
}

/** Web only: let the user pick a backup file and return its text (null if cancelled). */
export function pickBackupFileText(): Promise<string | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/json,.json';
    input.onchange = () => {
      const f = input.files?.[0];
      if (!f) return resolve(null);
      f.text().then(resolve, () => resolve(null));
    };
    // Some browsers fire 'cancel' when the picker is dismissed
    input.addEventListener('cancel', () => resolve(null));
    input.click();
  });
}

/**
 * Restore a backup. Keys in the backup replace the current values; keys not
 * in the backup (e.g. the API key) are left alone. Open screens update live
 * through the storage events.
 */
export async function restoreBackup(backup: BackupFile): Promise<void> {
  const items: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(backup.data)) {
    if (EXCLUDED_KEYS.has(key)) continue;
    items[key] = value;
  }
  const ok = await storage.multiSet(items);
  if (!ok) throw new Error('Could not write the restored data to storage.');
}

/** Ask the browser not to evict our storage under pressure (web only, best effort). */
export async function requestPersistentStorage(): Promise<void> {
  if (!isWeb) return;
  try {
    const s = (navigator as any).storage;
    if (s?.persist && !(await s.persisted?.())) await s.persist();
  } catch {
    // ignore
  }
}
