import { homeColors, radius, space, TOUCH } from '@/components/home/theme';
import type { DailyStatus } from '@/utils/daily-status';
import { parseWeight } from '@/utils/tdee';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

interface Props {
  status: DailyStatus;
  isDark: boolean;
  onLog: () => void;
  onSaveWeight: (kg: number) => Promise<void> | void;
}

const toneAccent = { remind: '#f59e0b', encourage: '#4f9cf5', celebrate: '#22c55e' } as const;

/** The day at a glance: one nudge, the streak, and the action it asks for. */
export function DailyStatusCard({ status, isDark, onLog, onSaveWeight }: Props) {
  const c = homeColors(isDark);
  const { nudge } = status;
  const [weight, setWeight] = useState('');
  const kg = parseWeight(weight);
  const weightValid = kg >= 25 && kg <= 350;

  const saveWeight = async () => {
    if (!weightValid) return;
    await onSaveWeight(Math.round(kg * 10) / 10);
    setWeight('');
  };

  return (
    <View
      accessibilityLabel="Today's status"
      style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
      <View style={styles.topRow}>
        <View style={[styles.dot, { backgroundColor: toneAccent[nudge.tone] }]} />
        <Text style={[styles.title, { color: c.text }]} numberOfLines={2}>
          {nudge.title}
        </Text>
        {status.streak > 0 && (
          <View
            accessibilityLabel={`${status.streak} day logging streak${status.streakAtRisk ? ', log today to keep it' : ''}`}
            style={[styles.streak, { backgroundColor: status.streakAtRisk ? c.warnBg : c.quiet, borderColor: status.streakAtRisk ? c.warnBorder : 'transparent' }]}>
            <Text style={[styles.streakText, { color: status.streakAtRisk ? c.warnText : c.text }]}>🔥 {status.streak}</Text>
          </View>
        )}
      </View>
      <Text style={[styles.body, { color: c.sub }]}>{nudge.body}</Text>

      {nudge.action === 'weigh' && (
        <View style={styles.weighRow}>
          <TextInput
            accessibilityLabel="Today's weight in kg"
            value={weight}
            onChangeText={setWeight}
            onSubmitEditing={saveWeight}
            placeholder={status.lastWeightKg ? `${status.lastWeightKg}` : 'kg'}
            placeholderTextColor={c.faint}
            keyboardType="decimal-pad"
            returnKeyType="done"
            style={[styles.weighInput, { backgroundColor: c.quiet, color: c.text, borderColor: c.border }]}
          />
          <Text style={[styles.unit, { color: c.sub }]}>kg</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: !weightValid }}
            disabled={!weightValid}
            onPress={saveWeight}
            style={({ pressed }) => [styles.button, { backgroundColor: c.accent, opacity: !weightValid ? 0.45 : pressed ? 0.85 : 1 }]}>
            <Text style={[styles.buttonText, { color: c.onAccent }]}>Save weight</Text>
          </Pressable>
        </View>
      )}

      {(nudge.action === 'log' || nudge.action === 'protein') && (
        <Pressable
          accessibilityRole="button"
          onPress={onLog}
          style={({ pressed }) => [styles.button, styles.logButton, { backgroundColor: c.tonal, opacity: pressed ? 0.85 : 1 }]}>
          <Text style={[styles.buttonText, { color: c.tonalText }]}>{nudge.action === 'protein' ? '+ Add protein' : '+ Log food'}</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: space.lg,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    gap: space.sm,
  },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 28 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  title: { flex: 1, fontSize: 17, fontWeight: '700', letterSpacing: -0.2 },
  body: { fontSize: 15, lineHeight: 21 },
  streak: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill, borderWidth: 1 },
  streakText: { fontSize: 14, fontWeight: '700' },
  weighRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.xs },
  weighInput: {
    width: 88,
    height: TOUCH,
    fontSize: 17,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  unit: { fontSize: 15 },
  button: {
    minHeight: TOUCH,
    paddingHorizontal: space.lg,
    borderRadius: radius.md,
    marginLeft: 'auto',
    alignItems: 'center',
    justifyContent: 'center',
  },
  logButton: { alignSelf: 'flex-start', marginLeft: 0, marginTop: space.xs },
  buttonText: { fontWeight: '700', fontSize: 15 },
});
