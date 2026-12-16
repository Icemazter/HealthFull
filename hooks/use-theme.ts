import { STORAGE_KEYS } from '@/utils/storage';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { usePersistedState } from './use-persisted-state';

type Pref = 'light' | 'dark' | null;

/** The saved choice read straight from localStorage (web, client only). */
function readSavedPref(): Pref {
  try {
    const v = JSON.parse(window.localStorage.getItem(STORAGE_KEYS.DARK_MODE) || 'null');
    return v === 'light' || v === 'dark' ? v : null;
  } catch {
    return null;
  }
}

export function useAppTheme() {
  const systemColorScheme = useColorScheme();
  const [storedScheme, setColorScheme, ready] = usePersistedState<Pref>(STORAGE_KEYS.DARK_MODE, null);
  // Anything but 'light' / 'dark' (e.g. a hand-edited or old value) means "follow the system"
  const colorScheme: Pref = storedScheme === 'light' || storedScheme === 'dark' ? storedScheme : null;

  // The web page is pre-rendered, so the first render must not depend on the
  // device; right after hydration use the saved choice even before the async
  // storage read finishes, so the wrong theme never flashes.
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  const pref: Pref = ready || Platform.OS !== 'web' ? colorScheme : hydrated ? readSavedPref() : null;

  const isDark = pref === 'dark' || (pref === null && systemColorScheme === 'dark');

  const toggleTheme = async () => {
    const newMode = colorScheme === 'dark' ? 'light' : colorScheme === 'light' ? null : 'dark';
    await setColorScheme(newMode);
  };

  return { isDark, colorScheme, setColorScheme, toggleTheme, ready };
}
