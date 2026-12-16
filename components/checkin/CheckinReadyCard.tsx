import { Palette } from '@/constants/theme';
import { usePersistedState } from '@/hooks/use-persisted-state';
import { useWeeklyCheckin } from '@/hooks/use-weekly-checkin';
import { STORAGE_KEYS } from '@/utils/storage';
import { TdeeBodyStats, TdeeFoodEntry, TdeeWeightEntry } from '@/utils/tdee';
import { router } from 'expo-router';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

/** Compact home-screen prompt shown only while a weekly check-in is ready. */
export function CheckinReadyCard({ isDark, refreshKey }: { isDark: boolean; refreshKey?: number }) {
  const [foods] = usePersistedState<TdeeFoodEntry[]>(STORAGE_KEYS.FOOD_ENTRIES, []);
  const [weights] = usePersistedState<TdeeWeightEntry[]>(STORAGE_KEYS.WEIGHT_HISTORY, []);
  const [stats] = usePersistedState<(TdeeBodyStats & { goal?: string }) | null>(STORAGE_KEYS.BODY_STATS, null);
  const [goals] = usePersistedState<Record<string, string | number> | null>(STORAGE_KEYS.MACRO_GOALS, null);
  const { ready, proposal } = useWeeklyCheckin({ foods, weights, stats, goals, refreshKey });

  if (!ready || !proposal.targets) return null;
  const change = proposal.changeKcal;
  return (
    <Pressable
      onPress={() => router.push(`/goals?checkin=${Date.now()}`)}
      style={({ pressed }) => [s.card, isDark && s.cardDark, pressed && { opacity: 0.85 }]}
      accessibilityRole="button"
      accessibilityLabel="Weekly check-in ready, review new targets"
    >
      <Text style={s.icon}>📅</Text>
      <View style={{ flex: 1 }}>
        <Text style={[s.title, isDark && s.titleDark]}>Weekly check-in ready</Text>
        <Text style={[s.sub, isDark && s.subDark]}>
          {change ? `New target ${proposal.targets.calories.toLocaleString('en-US')} kcal (${change > 0 ? '+' : '−'}${Math.abs(change)})` : `Target ${proposal.targets.calories.toLocaleString('en-US')} kcal`}
        </Text>
      </View>
      <Text style={[s.cta, isDark && s.ctaDark]}>Review ›</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginHorizontal: 16,
    marginTop: 12,
    padding: 14,
    borderRadius: 16,
    backgroundColor: 'rgba(0,102,204,0.07)',
    borderWidth: 1,
    borderColor: 'rgba(0,102,204,0.18)',
  },
  cardDark: { backgroundColor: 'rgba(96,165,250,0.10)', borderColor: 'rgba(96,165,250,0.25)' },
  icon: { fontSize: 22 },
  title: { fontSize: 15, fontWeight: '700', color: '#111827' },
  titleDark: { color: '#f3f4f6' },
  sub: { fontSize: 13, color: '#4b5563', marginTop: 2 },
  subDark: { color: '#9ca3af' },
  cta: { fontSize: 15, fontWeight: '700', color: Palette.primary },
  ctaDark: { color: '#60a5fa' },
});
