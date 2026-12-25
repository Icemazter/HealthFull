import { hevyService, HevyWorkoutSession, mergeSessions } from '@/utils/hevy';
import { storage, STORAGE_KEYS } from '@/utils/storage';
import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';

export type { HevyWorkoutSession };

const HEVY_WORKOUTS_KEY = 'hevy_workouts';
const HEVY_LAST_SYNC_KEY = 'hevy_last_sync';
const SYNC_INTERVAL = 60 * 60 * 1000; // 1 hour

export const useHevyWorkouts = () => {
  const [workouts, setWorkouts] = useState<HevyWorkoutSession[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [apiKeySet, setApiKeySet] = useState(false);

  const syncWorkouts = useCallback(async () => {
    if (!hevyService.hasApiKey()) return;
    try {
      setIsLoading(true);
      setError(null);
      const cached = (await storage.get<HevyWorkoutSession[]>(HEVY_WORKOUTS_KEY, [])) ?? [];
      const latest = await hevyService.getLatest(new Set(cached.map((w) => w.id)));
      const merged = mergeSessions(cached, latest);
      setWorkouts(merged);
      await storage.set(HEVY_WORKOUTS_KEY, merged);
      await storage.set(HEVY_LAST_SYNC_KEY, Date.now());
    } catch (err) {
      console.error('Failed to sync Hevy workouts:', err);
      setError(err instanceof Error ? err.message : 'Unknown error syncing workouts');
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Show what is cached; setting apiKeySet then starts the first sync below
  useEffect(() => {
    (async () => {
      const apiKey = await storage.get<string>(STORAGE_KEYS.HEVY_API_KEY);
      if (!apiKey) return;
      hevyService.setApiKey(apiKey);
      setWorkouts(mergeSessions([], (await storage.get<HevyWorkoutSession[]>(HEVY_WORKOUTS_KEY, [])) ?? []));
      setApiKeySet(true);
    })();
  }, []);

  // Sync now, every hour, and when the app comes to the foreground
  useEffect(() => {
    if (!apiKeySet) return;
    syncWorkouts();
    const interval = setInterval(syncWorkouts, SYNC_INTERVAL);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') syncWorkouts();
    });
    return () => {
      clearInterval(interval);
      subscription.remove();
    };
  }, [apiKeySet, syncWorkouts]);

  const setApiKey = useCallback(
    async (key: string) => {
      if (!(await hevyService.validateApiKey(key))) {
        setError('Could not reach Hevy with that key. Please check it and try again.');
        return false;
      }
      hevyService.setApiKey(key);
      await storage.set(STORAGE_KEYS.HEVY_API_KEY, key);
      setError(null);
      if (apiKeySet) await syncWorkouts();
      else setApiKeySet(true);
      return true;
    },
    [apiKeySet, syncWorkouts],
  );

  const clearApiKey = useCallback(async () => {
    await storage.multiRemove([STORAGE_KEYS.HEVY_API_KEY, HEVY_WORKOUTS_KEY, HEVY_LAST_SYNC_KEY]);
    hevyService.setApiKey('');
    setWorkouts([]);
    setApiKeySet(false);
    setError(null);
  }, []);

  return { workouts, isLoading, error, apiKeySet, setApiKey, clearApiKey, syncWorkouts };
};
