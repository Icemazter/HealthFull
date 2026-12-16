import { Palette } from '@/constants/theme';
import {
  CheckinProposal,
  DEFAULT_RATE,
  PlanGoal,
  RATE_OPTIONS,
  Targets,
  WeightPlan,
} from '@/utils/checkin';
import { parseWeight } from '@/utils/tdee';
import React, { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

interface Props {
  visible: boolean;
  isDark: boolean;
  proposal: CheckinProposal;
  plan: WeightPlan;
  onChangePlan: (plan: WeightPlan) => void;
  onApply: (targets: Targets) => void;
  onLater: () => void;
  onClose: () => void;
}

const GOALS: { id: PlanGoal; label: string }[] = [
  { id: 'lose', label: 'Lose' },
  { id: 'maintain', label: 'Maintain' },
  { id: 'gain', label: 'Gain' },
];

const fmt = (n: number) => Math.round(n).toLocaleString('en-US');
const signed = (n: number, digits = 1) =>
  `${n > 0 ? '+' : n < 0 ? '−' : '±'}${Math.abs(n).toFixed(digits)}`;

function Delta({ now, was, unit, isDark }: { now: number; was: number; unit: string; isDark: boolean }) {
  const d = Math.round(now - was);
  if (!was || d === 0) return <Text style={[s.delta, isDark && s.mutedDark]}>{was ? 'no change' : 'new'}</Text>;
  return (
    <Text style={[s.delta, s.deltaOn, isDark && s.deltaOnDark]}>
      {d > 0 ? '▲' : '▼'} {fmt(Math.abs(d))}
      {unit}
    </Text>
  );
}

export function CheckinSheet({ visible, isDark, proposal, plan, onChangePlan, onApply, onLater, onClose }: Props) {
  const p = proposal;
  const [target, setTarget] = useState(plan.targetWeightKg ? String(plan.targetWeightKg) : '');
  useEffect(() => {
    if (visible) setTarget(plan.targetWeightKg ? String(plan.targetWeightKg) : '');
  }, [visible, plan.targetWeightKg]);

  const ink = [s.ink, isDark && s.inkDark];
  const muted = [s.muted, isDark && s.mutedDark];
  const tile = [s.tile, isDark && s.tileDark];
  const est = p.estimate;

  const setGoal = (goal: PlanGoal) => onChangePlan({ ...plan, goal, ratePct: DEFAULT_RATE[goal], targetWeightKg: goal === 'maintain' ? null : plan.targetWeightKg });
  const commitTarget = () => {
    const kg = parseWeight(target);
    onChangePlan({ ...plan, targetWeightKg: Number.isFinite(kg) && kg >= 25 && kg <= 350 ? Math.round(kg * 10) / 10 : null });
  };

  const rows: { key: keyof Targets; label: string; unit: string }[] = [
    { key: 'protein', label: 'Protein', unit: 'g' },
    { key: 'carbs', label: 'Carbs', unit: 'g' },
    { key: 'fat', label: 'Fat', unit: 'g' },
    { key: 'fiber', label: 'Fiber', unit: 'g' },
  ];

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={s.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close check-in" />
        <View style={[s.sheet, isDark && s.sheetDark]} accessibilityLabel="Weekly check-in" accessibilityViewIsModal>
          <View style={s.headRow}>
            <Text style={[s.title, ink]} accessibilityRole="header">
              Weekly check-in
            </Text>
            <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel="Close">
              <Text style={[s.close, isDark && s.mutedDark]}>✕</Text>
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={{ paddingBottom: 8 }} showsVerticalScrollIndicator={false}>
            {/* 1. Your week */}
            <Text style={[s.section, isDark && s.mutedDark]}>YOUR WEEK</Text>
            <View style={s.tiles}>
              <View style={tile}>
                <Text style={[s.tileValue, ink]}>{p.week.avgIntake !== null ? fmt(p.week.avgIntake) : '—'}</Text>
                <Text style={muted}>avg kcal · {p.week.loggedDays}/7 days</Text>
              </View>
              <View style={tile}>
                <Text style={[s.tileValue, ink]}>
                  {p.week.weightChangeKg !== null ? `${signed(p.week.weightChangeKg)} kg` : '—'}
                </Text>
                <Text style={muted}>weight vs last week</Text>
              </View>
              <View style={tile}>
                <Text style={[s.tileValue, { color: Palette.primary }]}>{est.tdee !== null ? fmt(est.tdee) : '—'}</Text>
                <Text style={muted}>
                  maintenance{est.tdee !== null && est.plusMinus ? ` ±${fmt(est.plusMinus)}` : ''}
                </Text>
              </View>
            </View>
            {p.week.loggedDays < 5 && (
              <Text style={[s.note, isDark && s.noteDark]}>
                Only {p.week.loggedDays} complete day{p.week.loggedDays === 1 ? '' : 's'} logged. The estimate leans more
                on your body stats until you log most days.
              </Text>
            )}

            {/* 2. Plan */}
            <Text style={[s.section, isDark && s.mutedDark]}>YOUR PLAN</Text>
            <View style={[s.segment, isDark && s.segmentDark]} accessibilityRole="radiogroup">
              {GOALS.map((g) => {
                const on = plan.goal === g.id;
                return (
                  <Pressable
                    key={g.id}
                    style={[s.segItem, on && s.segOn, on && isDark && s.segOnDark]}
                    onPress={() => setGoal(g.id)}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on }}
              aria-checked={on}
                    accessibilityLabel={`${g.label} weight`}
                  >
                    <Text style={[s.segText, isDark && s.mutedDark, on && s.segTextOn, on && isDark && s.inkDark]}>{g.label}</Text>
                  </Pressable>
                );
              })}
            </View>

            {plan.goal !== 'maintain' && (
              <>
                <View style={s.chips}>
                  {RATE_OPTIONS[plan.goal].map((r) => {
                    const on = plan.ratePct === r;
                    const kg = p.weightKg ? (r * p.weightKg) / 100 : null;
                    return (
                      <Pressable
                        key={r}
                        style={[s.chip, isDark && s.chipDark, on && s.chipOn]}
                        onPress={() => onChangePlan({ ...plan, ratePct: r })}
                        accessibilityRole="radio"
                        accessibilityState={{ checked: on }}
              aria-checked={on}
                        accessibilityLabel={`${r}% of body weight per week`}
                      >
                        <Text style={[s.chipText, isDark && s.inkDark, on && s.chipTextOn]}>
                          {kg !== null ? `${kg.toFixed(2)} kg` : `${r}%`}
                        </Text>
                        <Text style={[s.chipSub, isDark && s.mutedDark, on && s.chipTextOn]}>{r}%/wk</Text>
                      </Pressable>
                    );
                  })}
                </View>
                <View style={s.targetRow}>
                  <Text style={[s.targetLabel, ink]}>Target weight</Text>
                  <TextInput
                    value={target}
                    onChangeText={setTarget}
                    onBlur={commitTarget}
                    onSubmitEditing={commitTarget}
                    keyboardType="decimal-pad"
                    placeholder="optional"
                    placeholderTextColor={isDark ? '#666' : '#9ca3af'}
                    style={[s.targetInput, isDark && s.targetInputDark]}
                    accessibilityLabel="Target weight in kg"
                    returnKeyType="done"
                  />
                  <Text style={muted}>kg</Text>
                </View>
              </>
            )}
            {p.reachedTarget && (
              <Text style={[s.note, s.noteGood]}>🎉 You reached your target weight, so these targets hold it.</Text>
            )}

            {/* 3. New targets */}
            <Text style={[s.section, isDark && s.mutedDark]}>NEW DAILY TARGETS</Text>
            {p.canRecommend && p.targets ? (
              <View style={[s.result, isDark && s.resultDark]}>
                <View style={s.kcalRow}>
                  <View>
                    <Text style={[s.kcal, ink]}>
                      {fmt(p.targets.calories)}
                      <Text style={[s.kcalUnit, isDark && s.mutedDark]}> kcal</Text>
                    </Text>
                    <Delta now={p.targets.calories} was={p.previous.calories} unit=" kcal" isDark={isDark} />
                  </View>
                  <Text style={[s.pace, isDark && s.mutedDark]}>
                    {p.plannedKgPerWeek === 0 ? 'Hold weight' : `${signed(p.plannedKgPerWeek, 2)} kg / week`}
                  </Text>
                </View>
                <View style={[s.divider, isDark && s.dividerDark]} />
                {rows.map((r) => (
                  <View key={r.key} style={s.macroRow}>
                    <Text style={[s.macroLabel, isDark && s.mutedDark]}>{r.label}</Text>
                    <Text style={[s.macroValue, ink]}>
                      {fmt(p.targets![r.key])}
                      {r.unit}
                    </Text>
                    <View style={s.macroDelta}>
                      <Delta now={p.targets![r.key]} was={p.previous[r.key]} unit={r.unit} isDark={isDark} />
                    </View>
                  </View>
                ))}
                {p.limitedBy && (
                  <Text style={[s.note, isDark && s.noteDark, { marginTop: 10 }]}>
                    {p.limitedBy === 'floor'
                      ? 'Held at a safe minimum intake. Losing slower is fine.'
                      : p.limitedBy === 'max-deficit'
                        ? 'Capped at 25% under maintenance to protect muscle and energy.'
                        : 'Capped at 20% over maintenance to limit fat gain.'}
                  </Text>
                )}
              </View>
            ) : (
              <Text style={[s.note, isDark && s.noteDark]}>{p.blocker}</Text>
            )}
          </ScrollView>

          <View style={s.actions}>
            <Pressable
              style={[s.secondary, isDark && s.secondaryDark]}
              onPress={onLater}
              accessibilityRole="button"
            >
              <Text style={[s.secondaryText, isDark && s.inkDark]}>Not now</Text>
            </Pressable>
            <Pressable
              style={[s.primary, !(p.canRecommend && p.targets) && s.disabled]}
              disabled={!(p.canRecommend && p.targets)}
              onPress={() => p.targets && onApply(p.targets)}
              accessibilityRole="button"
            >
              <Text style={s.primaryText}>Apply new targets</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end', alignItems: 'center' },
  sheet: {
    width: '100%',
    maxWidth: 520,
    maxHeight: '92%',
    backgroundColor: '#fff',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 28,
  },
  sheetDark: { backgroundColor: '#161616' },
  headRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  title: { fontSize: 22, fontWeight: '700' },
  close: { fontSize: 18, color: '#6b7280', padding: 4 },
  ink: { color: '#111827' },
  inkDark: { color: '#f3f4f6' },
  muted: { fontSize: 12, color: '#6b7280', marginTop: 2 },
  mutedDark: { color: '#9ca3af' },
  section: { fontSize: 12, fontWeight: '700', letterSpacing: 0.8, color: '#6b7280', marginTop: 18, marginBottom: 8 },
  tiles: { flexDirection: 'row', gap: 8 },
  tile: { flex: 1, backgroundColor: '#f6f7f9', borderRadius: 14, padding: 12 },
  tileDark: { backgroundColor: '#222' },
  tileValue: { fontSize: 18, fontWeight: '700' },
  note: { fontSize: 13, lineHeight: 18, color: '#92400e', backgroundColor: 'rgba(245,158,11,0.12)', borderRadius: 10, padding: 10, marginTop: 8 },
  noteDark: { color: '#fcd34d', backgroundColor: 'rgba(245,158,11,0.15)' },
  noteGood: { color: '#166534', backgroundColor: 'rgba(22,163,74,0.12)' },
  segment: { flexDirection: 'row', backgroundColor: '#f1f2f4', borderRadius: 12, padding: 3 },
  segmentDark: { backgroundColor: '#222' },
  segItem: { flex: 1, paddingVertical: 9, borderRadius: 10, alignItems: 'center' },
  segOn: { backgroundColor: '#fff', shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 4, shadowOffset: { width: 0, height: 1 } },
  segOnDark: { backgroundColor: '#3a3a3a' },
  segText: { fontSize: 15, fontWeight: '600', color: '#6b7280' },
  segTextOn: { color: '#111827' },
  chips: { flexDirection: 'row', gap: 8, marginTop: 10, flexWrap: 'wrap' },
  chip: { flexGrow: 1, flexBasis: 70, borderWidth: 1, borderColor: '#e5e7eb', borderRadius: 12, paddingVertical: 8, alignItems: 'center' },
  chipDark: { borderColor: '#333' },
  chipOn: { backgroundColor: Palette.primary, borderColor: Palette.primary },
  chipText: { fontSize: 15, fontWeight: '700', color: '#111827' },
  chipSub: { fontSize: 11, color: '#6b7280', marginTop: 1 },
  chipTextOn: { color: '#fff' },
  targetRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12 },
  targetLabel: { flex: 1, fontSize: 15 },
  targetInput: { width: 90, borderWidth: 1, borderColor: '#e5e7eb', borderRadius: 10, paddingVertical: 8, paddingHorizontal: 10, fontSize: 16, textAlign: 'right', color: '#111827' },
  targetInputDark: { borderColor: '#333', color: '#f3f4f6' },
  result: { backgroundColor: '#f6f7f9', borderRadius: 16, padding: 16 },
  resultDark: { backgroundColor: '#222' },
  kcalRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  kcal: { fontSize: 34, fontWeight: '800', letterSpacing: -0.5 },
  kcalUnit: { fontSize: 15, fontWeight: '600', color: '#6b7280' },
  pace: { fontSize: 13, fontWeight: '600', color: '#6b7280', marginTop: 8 },
  delta: { fontSize: 12, fontWeight: '600', color: '#6b7280' },
  deltaOn: { color: Palette.primary },
  deltaOnDark: { color: '#60a5fa' },
  divider: { height: 1, backgroundColor: '#e5e7eb', marginVertical: 12 },
  dividerDark: { backgroundColor: '#333' },
  macroRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 5 },
  macroLabel: { flex: 1, fontSize: 15, color: '#4b5563' },
  macroValue: { width: 70, fontSize: 16, fontWeight: '700', textAlign: 'right' },
  macroDelta: { width: 84, alignItems: 'flex-end' },
  actions: { flexDirection: 'row', gap: 10, marginTop: 14 },
  primary: { flex: 2, backgroundColor: Palette.primary, borderRadius: 14, paddingVertical: 15, alignItems: 'center' },
  primaryText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  disabled: { opacity: 0.4 },
  secondary: { flex: 1, borderRadius: 14, paddingVertical: 15, alignItems: 'center', backgroundColor: '#f1f2f4' },
  secondaryDark: { backgroundColor: '#262626' },
  secondaryText: { fontSize: 16, fontWeight: '600', color: '#111827' },
});
