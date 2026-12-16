import { recipeColors } from '@/components/recipes/theme';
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
  const c = recipeColors(isDark);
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
      style={[styles.card, { backgroundColor: c.card, borderColor: c.border, borderLeftColor: toneAccent[nudge.tone] }]}>
      <View style={styles.topRow}>
        <Text style={[styles.title, { color: c.text }]} numberOfLines={2}>
          {nudge.title}
        </Text>
        {status.streak > 0 && (
          <View
            accessibilityLabel={`${status.streak} day logging streak${status.streakAtRisk ? ', log today to keep it' : ''}`}
            style={[styles.streak, { backgroundColor: status.streakAtRisk ? '#f59e0b22' : c.chip }]}>
            <Text style={[styles.streakText, { color: status.streakAtRisk ? '#d97706' : c.text }]}>🔥 {status.streak}</Text>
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
            style={[styles.weighInput, { backgroundColor: c.inputBg, color: c.text, borderColor: c.border }]}
          />
          <Text style={[styles.unit, { color: c.sub }]}>kg</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: !weightValid }}
            disabled={!weightValid}
            onPress={saveWeight}
            style={[styles.button, { backgroundColor: c.primary, opacity: weightValid ? 1 : 0.4 }]}>
            <Text style={styles.buttonText}>Save weight</Text>
          </Pressable>
        </View>
      )}

      {(nudge.action === 'log' || nudge.action === 'protein') && (
        <Pressable accessibilityRole="button" onPress={onLog} style={[styles.button, styles.logButton, { backgroundColor: c.primary }]}>
          <Text style={styles.buttonText}>{nudge.action === 'protein' ? '+ Add protein' : '+ Log food'}</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: 16,
    marginTop: 12,
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderLeftWidth: 4,
    gap: 6,
  },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { flex: 1, fontSize: 17, fontWeight: '700' },
  body: { fontSize: 14, lineHeight: 20 },
  streak: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  streakText: { fontSize: 14, fontWeight: '700' },
  weighRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 },
  weighInput: { width: 90, fontSize: 18, paddingVertical: 8, paddingHorizontal: 10, borderRadius: 10, borderWidth: 1 },
  unit: { fontSize: 15 },
  button: { paddingVertical: 10, paddingHorizontal: 14, borderRadius: 10, marginLeft: 'auto' },
  logButton: { alignSelf: 'flex-start', marginLeft: 0, marginTop: 6 },
  buttonText: { color: '#fff', fontWeight: '700', fontSize: 15 },
});
