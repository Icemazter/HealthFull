import { Nutrients } from './recipes';
import { storage } from './storage';

/**
 * Foods the user has scanned or entered, stored per 100 g (or 100 ml) so they
 * can be reused at any amount: in recipes, and to make repeat scans instant
 * and work offline.
 */

export const FOOD_LIBRARY_KEY = 'food_library';
const MAX_FOODS = 500;

export interface LibraryFood {
  id: string;
  name: string;
  per100: Nutrients;
  unit: 'g' | 'ml';
  /** One serving in g/ml, if known (from the package) */
  servingSize?: number;
  barcode?: string;
  imageUrl?: string;
  lastUsed: number;
  uses: number;
}

export async function getFoodLibrary(): Promise<LibraryFood[]> {
  const list = (await storage.get<LibraryFood[]>(FOOD_LIBRARY_KEY, [])) ?? [];
  return Array.isArray(list) ? list : [];
}

export async function findFoodByBarcode(barcode: string): Promise<LibraryFood | null> {
  const list = await getFoodLibrary();
  return list.find((f) => f.barcode === barcode) ?? null;
}

// Serialise writes: concurrent read-modify-write calls would drop updates
let queue: Promise<unknown> = Promise.resolve();
const serial = <T,>(fn: () => Promise<T>): Promise<T> => {
  const run = queue.then(fn, fn);
  queue = run.catch(() => undefined);
  return run;
};

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Insert or update a food and mark it used. Matched by barcode first, then by
 * name (so a typed-in food picks up the barcode it was entered for).
 */
export function rememberFood(
  food: Omit<LibraryFood, 'id' | 'lastUsed' | 'uses'> & Partial<Pick<LibraryFood, 'id'>>,
): Promise<LibraryFood> {
  return serial(async () => {
    const list = await getFoodLibrary();
    let idx = food.barcode ? list.findIndex((f) => f.barcode === food.barcode) : -1;
    if (idx < 0) idx = list.findIndex((f) => sameName(f.name, food.name) && (!f.barcode || !food.barcode));
    const now = Date.now();
    const merged: LibraryFood =
      idx >= 0
        ? {
            ...list[idx],
            ...food,
            barcode: food.barcode ?? list[idx].barcode,
            id: list[idx].id,
            lastUsed: now,
            uses: list[idx].uses + 1,
          }
        : { ...food, id: food.id ?? `food_${now}_${Math.random().toString(36).slice(2, 7)}`, lastUsed: now, uses: 1 };
    const rest = idx >= 0 ? [...list.slice(0, idx), ...list.slice(idx + 1)] : list;
    await storage.set(FOOD_LIBRARY_KEY, [merged, ...rest].slice(0, MAX_FOODS));
    return merged;
  });
}

/** Search: matches every word; most used + most recent first. */
export function searchFoods<T extends { name: string; lastUsed?: number; uses?: number }>(foods: T[], query: string): T[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const hits = words.length ? foods.filter((f) => words.every((w) => f.name.toLowerCase().includes(w))) : foods;
  return [...hits].sort((a, b) => (b.lastUsed ?? 0) + (b.uses ?? 0) * 864e5 - ((a.lastUsed ?? 0) + (a.uses ?? 0) * 864e5));
}
