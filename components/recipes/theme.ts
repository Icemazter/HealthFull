import { Palette } from '@/constants/theme';

export const recipeColors = (isDark: boolean) =>
  isDark
    ? {
        bg: '#0b0f17',
        card: '#151b26',
        cardAlt: '#1c2431',
        border: '#263041',
        text: '#f1f5f9',
        sub: '#94a3b8',
        faint: '#64748b',
        primary: '#4f9cf5',
        primaryText: '#ffffff',
        danger: '#f87171',
        inputBg: '#0f1520',
        chip: '#1c2431',
        chipActive: '#4f9cf5',
      }
    : {
        bg: '#f6f7f9',
        card: '#ffffff',
        cardAlt: '#f1f4f8',
        border: '#e3e7ee',
        text: '#111827',
        sub: '#5b6474',
        faint: '#9aa3b2',
        primary: Palette.primary,
        primaryText: '#ffffff',
        danger: '#dc2626',
        inputBg: '#f1f4f8',
        chip: '#eef2f7',
        chipActive: Palette.primary,
      };

export type RecipeColors = ReturnType<typeof recipeColors>;

export const fmt = (n: number, digits = 0) => {
  if (!Number.isFinite(n)) return '0';
  const f = Math.pow(10, digits);
  return String(Math.round(n * f) / f);
};
