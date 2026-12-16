import { Platform } from 'react-native';

/**
 * Select a number box's whole value when it's tapped, so typing replaces it.
 * RN's selectTextOnFocus is unreliable in iOS Safari / home-screen apps, which
 * need the selection set just after focus.
 */
export const selectAllOnFocus =
  Platform.OS === 'web'
    ? {
        onFocus: (e: any) => {
          const el = e?.target ?? e?.nativeEvent?.target;
          setTimeout(() => {
            try {
              el?.setSelectionRange?.(0, String(el.value ?? '').length);
            } catch {
              el?.select?.();
            }
          }, 0);
        },
      }
    : { selectTextOnFocus: true };
