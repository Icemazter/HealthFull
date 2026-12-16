import { recipeColors } from '@/components/recipes/theme';

/**
 * Home screen design tokens: the recipe palette plus a few extras, one
 * spacing scale and one radius scale so every card lines up.
 */
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 10, md: 14, lg: 20, pill: 999 } as const;
/** Minimum touch target (iOS HIG) */
export const TOUCH = 44;

export const homeColors = (isDark: boolean) => {
  const base = recipeColors(isDark);
  return isDark
    ? {
        ...base,
        bg: '#0b0f17',
        card: '#141a24',
        border: '#232c3a',
        sub: '#a3adbd',
        faint: '#6b7689',
        track: '#232c3a',
        ring: '#4f9cf5',
        over: '#f87171',
        // Filled buttons: dark enough for white text (5:1)
        accent: '#2563eb',
        onAccent: '#ffffff',
        // Accent used as text on the page/card background
        accentText: '#7ab4ff',
        tonal: '#172338',
        tonalText: '#a9cdff',
        quiet: '#1b2230',
        danger: '#f87171',
        // Filled destructive area (swipe to delete): white text on it at 4.5:1+
        dangerFill: '#dc2626',
        onDanger: '#ffffff',
        // Snackbar: a raised surface that stands out from the page
        snack: '#2a3446',
        snackText: '#f1f5f9',
        snackAction: '#9cc8ff',
        star: '#fbbf24',
        warnBg: '#21190b',
        warnBorder: '#4a3712',
        warnText: '#f5c26b',
        macro: { protein: '#8b98ff', carbs: '#f5c04f', fat: '#f07da0', fiber: '#4fd1a0' },
      }
    : {
        ...base,
        bg: '#f5f6f8',
        card: '#ffffff',
        border: '#e6e9ef',
        text: '#0f172a',
        sub: '#5b6474',
        faint: '#8a93a3',
        track: '#edf0f4',
        ring: '#0066cc',
        over: '#d93036',
        accent: '#0066cc',
        onAccent: '#ffffff',
        accentText: '#0062c4',
        tonal: '#e8f1fc',
        tonalText: '#0055aa',
        quiet: '#f1f3f7',
        danger: '#c62828',
        dangerFill: '#d92d2d',
        onDanger: '#ffffff',
        // Snackbar: inverse surface, like iOS/Material toasts
        snack: '#1e2533',
        snackText: '#f8fafc',
        snackAction: '#8cc2ff',
        star: '#e59a00',
        warnBg: '#fff8eb',
        warnBorder: '#f3dcaa',
        warnText: '#7a4a00',
        macro: { protein: '#5b6cf0', carbs: '#e8a317', fat: '#e0567a', fiber: '#1fa971' },
      };
};

export type HomeColors = ReturnType<typeof homeColors>;
