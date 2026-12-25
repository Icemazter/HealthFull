import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

const dayString = () => new Date().toDateString();

/**
 * Today's date string, kept current: it changes at midnight and when the app
 * comes back to the foreground (a home-screen app can stay open for days).
 */
export function useToday(): string {
  const [today, setToday] = useState(dayString);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const update = () => {
      setToday(dayString());
      clearTimeout(timer);
      const midnight = new Date();
      midnight.setHours(24, 0, 0, 0);
      timer = setTimeout(update, midnight.getTime() - Date.now() + 50);
    };
    update();
    const sub = AppState.addEventListener('change', (state) => state === 'active' && update());
    return () => {
      clearTimeout(timer);
      sub.remove();
    };
  }, []);

  return today;
}
