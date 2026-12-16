import { normalizeRecipe, Recipe, refreshLinkedRecipes } from '@/utils/recipes';
import { storage, storageEvents, STORAGE_KEYS } from '@/utils/storage';
import { useCallback, useEffect, useRef, useState } from 'react';

const normalizeAll = (list: Recipe[] | null | undefined) => (Array.isArray(list) ? list.map(normalizeRecipe) : []);

/**
 * Recipes in storage. Writes always start from the latest stored list (not a
 * possibly stale render copy), so quick successive edits can't drop changes,
 * and every screen using the hook stays in sync via storage events.
 */
export function useRecipes() {
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [loading, setLoading] = useState(true);
  const latest = useRef<Recipe[]>([]);

  const apply = useCallback((list: Recipe[]) => {
    latest.current = list;
    setRecipes(list);
  }, []);

  const loadRecipes = useCallback(async () => {
    setLoading(true);
    const stored = await storage.get<Recipe[]>(STORAGE_KEYS.RECIPES, []);
    const normalized = normalizeAll(stored);
    apply(normalized);
    // Persist migrated data once (e.g. per-100g values, repaired basics)
    if (JSON.stringify(normalized) !== JSON.stringify(stored ?? [])) {
      await storage.set(STORAGE_KEYS.RECIPES, normalized);
    }
    setLoading(false);
  }, [apply]);

  useEffect(() => {
    loadRecipes();
    return storageEvents.subscribe(STORAGE_KEYS.RECIPES, (value) => apply(normalizeAll(value)));
  }, [loadRecipes, apply]);

  const write = useCallback(async (update: (list: Recipe[]) => Recipe[]) => {
    const current = normalizeAll(await storage.get<Recipe[]>(STORAGE_KEYS.RECIPES, []));
    const next = update(current);
    apply(next);
    await storage.set(STORAGE_KEYS.RECIPES, next);
  }, [apply]);

  /** Insert or update by id; recipes made with this one follow its new values. */
  const saveRecipe = useCallback(
    async (recipe: Recipe) => {
      const r = normalizeRecipe({ ...recipe, lastModified: Date.now() });
      await write((list) =>
        refreshLinkedRecipes(list.some((x) => x.id === r.id) ? list.map((x) => (x.id === r.id ? r : x)) : [...list, r]),
      );
      return r;
    },
    [write],
  );

  /** Remove by id. Returns what was removed and where, so it can be undone. */
  const deleteRecipe = useCallback(
    async (recipeId: string): Promise<{ recipe: Recipe; index: number } | null> => {
      let removed: { recipe: Recipe; index: number } | null = null;
      await write((list) => {
        const index = list.findIndex((r) => r.id === recipeId);
        if (index < 0) return list;
        removed = { recipe: list[index], index };
        return list.filter((r) => r.id !== recipeId);
      });
      return removed;
    },
    [write],
  );

  /** Undo a delete: put the recipe back unchanged at its old position. */
  const restoreRecipe = useCallback(
    async (recipe: Recipe, index: number) => {
      await write((list) => {
        if (list.some((r) => r.id === recipe.id)) return list;
        const next = [...list];
        next.splice(Math.max(0, Math.min(index, next.length)), 0, recipe);
        return next;
      });
    },
    [write],
  );

  return { recipes, loading, saveRecipe, deleteRecipe, restoreRecipe, loadRecipes };
}
