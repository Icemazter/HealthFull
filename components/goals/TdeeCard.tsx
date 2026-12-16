import { Palette } from '@/constants/theme';
import { estimateTdee, projectedKgPerWeek, TdeeBodyStats, TdeeFoodEntry, TdeeWeightEntry } from '@/utils/tdee';
import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

interface Props {
  isDark: boolean;
  foods: TdeeFoodEntry[];
  weights: TdeeWeightEntry[];
  stats?: TdeeBodyStats | null;
  calorieGoal: number;
  onUseAsGoal?: (kcal: number) => void;
}

const signed = (n: number, digits = 2) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toFixed(digits)}`;

export function TdeeCard({ isDark, foods, weights, stats, calorieGoal, onUseAsGoal }: Props) {
  const est = useMemo(() => estimateTdee(foods, weights, stats), [foods, weights, stats]);
  const sub = [styles.sub, isDark && styles.subDark];

  return (
    <View style={[styles.card, isDark && styles.cardDark]}>
      <Text style={[styles.title, isDark && styles.titleDark]}>🔥 Your Real Maintenance</Text>
      <Text style={sub}>
        Worked out from what you log and how your weight trends, weighting recent weeks most. It starts from
        your body stats and becomes personal as your data builds up.
      </Text>

      {est.tdee === null ? (
        <Text style={[styles.hint, isDark && styles.subDark]}>
          Fill in Body Stats above for a starting estimate, then log food and weigh in to make it personal.
        </Text>
      ) : null}

      {est.basis === 'formula' || est.basis === 'none' ? (
        <>
          {est.tdee !== null && (
            <View style={styles.row}>
              <View style={[styles.box, isDark && styles.boxDark]}>
                <Text style={[styles.value, { color: Palette.primary }]}>{est.tdee}</Text>
                <Text style={[styles.label, isDark && styles.subDark]}>kcal/day · formula guess ±{est.plusMinus}</Text>
              </View>
            </View>
          )}
          <View style={[styles.progressBox, isDark && styles.boxDark]}>
            <Text style={[styles.progressLine, isDark && styles.textDark]}>
              📅 Fully logged days: <Text style={styles.bold}>{est.loggedDays}</Text>
            </Text>
            <Text style={[styles.progressLine, isDark && styles.textDark]}>
              ⚖️ Weigh-ins: <Text style={styles.bold}>{est.weighIns}</Text>
              {est.weighIns > 1 ? ` over ${est.weightSpanDays} days` : ''}
            </Text>
          </View>
          <Text style={[styles.hint, isDark && styles.subDark]}>
            To personalise it: {est.missing.join(', ')}. Weigh yourself in the morning after the toilet, before
            eating, and log everything you eat, even on bad days.
          </Text>
        </>
      ) : (
        <>
          <View style={styles.row}>
            <View style={[styles.box, isDark && styles.boxDark]}>
              <Text style={[styles.value, { color: Palette.primary }]}>{est.tdee}</Text>
              <Text style={[styles.label, isDark && styles.subDark]}>kcal/day maintenance ±{est.plusMinus}</Text>
            </View>
            <View style={[styles.box, isDark && styles.boxDark]}>
              <Text style={[styles.value, isDark && styles.textDark]}>{est.avgIntake}</Text>
              <Text style={[styles.label, isDark && styles.subDark]}>avg intake ({est.loggedDays} days)</Text>
            </View>
            <View style={[styles.box, isDark && styles.boxDark]}>
              <Text style={[styles.value, isDark && styles.textDark]}>{signed(est.trendKgPerWeek ?? 0)}</Text>
              <Text style={[styles.label, isDark && styles.subDark]}>kg/week trend</Text>
            </View>
          </View>

          {calorieGoal > 0 && (
            <Text style={[styles.hint, isDark && styles.subDark]}>
              At your current goal of <Text style={styles.bold}>{calorieGoal} kcal</Text> you&apos;d expect about{' '}
              <Text style={styles.bold}>{signed(projectedKgPerWeek(calorieGoal, est.tdee!))} kg/week</Text>.
            </Text>
          )}
          <Text style={[styles.confidence, isDark && styles.subDark]}>
            Confidence: {est.confidence} · {Math.round(est.dataWeight * 100)}% from your own data
            {est.formulaTdee ? `, formula alone says ${est.formulaTdee}` : ''}
            {est.confidence !== 'high' ? '. Sharpens with more logged days and weigh-ins.' : ''}
          </Text>

          {onUseAsGoal && Math.abs(est.tdee! - calorieGoal) >= 50 && (
            <Pressable accessibilityRole="button" style={styles.btn} onPress={() => onUseAsGoal(est.tdee!)}>
              <Text style={styles.btnText}>Set calorie goal to maintenance ({est.tdee})</Text>
            </Pressable>
          )}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    margin: 16,
    marginBottom: 0,
    padding: 20,
    backgroundColor: Palette.white,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#e6e9ef',
  },
  cardDark: { backgroundColor: '#141a24', borderColor: '#232c3a' },
  title: { fontSize: 19, fontWeight: '700', color: '#0f172a', marginBottom: 10 },
  titleDark: { color: '#f3f4f6' },
  sub: { fontSize: 14, lineHeight: 20, color: '#4b5563' },
  subDark: { color: '#9ca3af' },
  textDark: { color: '#f3f4f6' },
  bold: { fontWeight: '700' },
  row: { flexDirection: 'row', gap: 8, marginTop: 14 },
  box: { flex: 1, backgroundColor: '#f0f4ff', borderRadius: 12, paddingVertical: 12, paddingHorizontal: 6, alignItems: 'center' },
  boxDark: { backgroundColor: '#111827' },
  value: { fontSize: 22, fontWeight: '800', color: '#111827' },
  label: { fontSize: 11, color: '#6b7280', marginTop: 4, textAlign: 'center' },
  progressBox: { marginTop: 14, backgroundColor: '#f0f4ff', borderRadius: 12, padding: 12, gap: 6 },
  progressLine: { fontSize: 14, color: '#111827' },
  hint: { marginTop: 12, fontSize: 14, lineHeight: 20, color: '#4b5563' },
  confidence: { marginTop: 8, fontSize: 12, color: '#6b7280' },
  btn: { marginTop: 14, backgroundColor: Palette.primary, borderRadius: 12, paddingVertical: 13, alignItems: 'center' },
  btnText: { color: '#fff', fontSize: 15, fontWeight: '700' },
});
