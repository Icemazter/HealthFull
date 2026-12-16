import { CheckinSheet } from '@/components/checkin/CheckinSheet';
import { Palette } from '@/constants/theme';
import { useWeeklyCheckin } from '@/hooks/use-weekly-checkin';
import { Targets } from '@/utils/checkin';
import { TdeeBodyStats, TdeeFoodEntry, TdeeWeightEntry } from '@/utils/tdee';
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

interface Props {
  isDark: boolean;
  foods: TdeeFoodEntry[];
  weights: TdeeWeightEntry[];
  stats?: (TdeeBodyStats & { goal?: string }) | null;
  goals: Partial<Record<keyof Targets, string | number>>;
  onApply: (targets: Targets) => void;
  /** Opens the sheet whenever this changes to a new non-empty value (e.g. from the home screen's card) */
  openKey?: string;
}

const GOAL_TEXT = { lose: 'Losing', maintain: 'Maintaining', gain: 'Gaining' } as const;

export function WeeklyCheckinCard({ isDark, foods, weights, stats, goals, onApply, openKey }: Props) {
  const c = useWeeklyCheckin({ foods, weights, stats, goals });
  const [open, setOpen] = useState(false);
  const [justApplied, setJustApplied] = useState(false);
  useEffect(() => {
    if (openKey) setOpen(true);
  }, [openKey]);

  const p = c.proposal;
  const kgWeek = p.weightKg ? (c.plan.ratePct * p.weightKg) / 100 : 0;
  const planLine =
    c.plan.goal === 'maintain'
      ? 'Maintaining weight'
      : `${GOAL_TEXT[c.plan.goal]} ${kgWeek.toFixed(2)} kg a week${c.plan.targetWeightKg ? ` → ${c.plan.targetWeightKg} kg` : ''}`;
  const sub = [s.sub, isDark && s.subDark];

  return (
    <View style={[s.card, isDark && s.cardDark]} accessibilityLabel="Weekly check-in card">
      <View style={s.head}>
        <Text style={[s.title, isDark && s.titleDark]}>📅 Weekly Check-in</Text>
        {c.ready && (
          <View style={s.badge}>
            <Text style={s.badgeText}>Ready</Text>
          </View>
        )}
      </View>
      <Text style={sub}>
        Once a week your calorie and macro targets are reset from your real maintenance and your plan, so your progress
        stays on pace.
      </Text>

      <View style={[s.plan, isDark && s.planDark]}>
        <Text style={[s.planText, isDark && s.inkDark]}>{planLine}</Text>
        <Text style={sub}>
          {justApplied
            ? '✓ New targets applied'
            : c.lastCheckin
              ? p.due
                ? 'Check-in due now'
                : `Next check-in in ${p.daysUntilDue} day${p.daysUntilDue === 1 ? '' : 's'}`
              : 'No check-in yet'}
        </Text>
      </View>

      <Pressable
        style={[s.button, !c.ready && s.buttonQuiet, !c.ready && isDark && s.buttonQuietDark]}
        onPress={() => {
          setJustApplied(false);
          setOpen(true);
        }}
        accessibilityRole="button"
      >
        <Text style={[s.buttonText, !c.ready && s.buttonTextQuiet, !c.ready && isDark && s.linkDark]}>
          {c.ready ? 'Start check-in' : 'Review plan & targets'}
        </Text>
      </Pressable>

      <CheckinSheet
        visible={open}
        isDark={isDark}
        proposal={p}
        plan={c.plan}
        onChangePlan={c.setPlan}
        onApply={(t) => {
          onApply(t);
          c.record(t);
          setOpen(false);
          setJustApplied(true);
        }}
        onLater={() => {
          if (p.due) c.snooze();
          setOpen(false);
        }}
        onClose={() => setOpen(false)}
      />
    </View>
  );
}

const s = StyleSheet.create({
  card: { margin: 16, marginBottom: 0, padding: 20, backgroundColor: Palette.white, borderRadius: 20, borderWidth: 1, borderColor: '#e6e9ef' },
  cardDark: { backgroundColor: '#141a24', borderColor: '#232c3a' },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  title: { fontSize: 19, fontWeight: '700', color: '#0f172a' },
  titleDark: { color: '#f3f4f6' },
  linkDark: { color: '#7ab4ff' },
  badge: { backgroundColor: 'rgba(22,163,74,0.14)', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  badgeText: { color: '#16a34a', fontWeight: '700', fontSize: 12 },
  sub: { fontSize: 14, lineHeight: 20, color: '#4b5563' },
  subDark: { color: '#9ca3af' },
  inkDark: { color: '#f3f4f6' },
  plan: { marginTop: 14, padding: 12, borderRadius: 12, backgroundColor: '#f6f7f9' },
  planDark: { backgroundColor: '#222' },
  planText: { fontSize: 16, fontWeight: '700', color: '#111827', marginBottom: 2 },
  button: { marginTop: 14, backgroundColor: Palette.primary, borderRadius: 12, paddingVertical: 13, alignItems: 'center' },
  buttonQuiet: { backgroundColor: 'rgba(0,102,204,0.08)' },
  buttonQuietDark: { backgroundColor: 'rgba(96,165,250,0.12)' },
  buttonText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  buttonTextQuiet: { color: Palette.primary },
});
