import { homeColors, radius, space, TOUCH } from '@/components/home/theme';
import { useAppTheme } from '@/hooks/use-theme';
import { storage, STORAGE_KEYS } from '@/utils/storage';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

interface Routine {
  id: string;
  name: string;
  exercises: string[];
  lastUsed?: number;
}

interface WorkoutTemplate {
  id: string;
  name: string;
  exercises: Array<{ exerciseId: string; exerciseName: string }>;
  createdAt: number;
}

export default function WorkoutHubScreen() {
  const insets = useSafeAreaInsets();
  const { isDark } = useAppTheme();
  const c = homeColors(isDark);
  const [recentRoutines, setRecentRoutines] = useState<Routine[]>([]);
  const [workoutHistory, setWorkoutHistory] = useState<any[]>([]);
  const [templates, setTemplates] = useState<WorkoutTemplate[]>([]);

  // On focus, not just on mount: a workout or routine saved on the next screen shows up on the way back
  useFocusEffect(
    useCallback(() => {
      loadData();
    }, []),
  );

  const loadData = async () => {
    try {
      const routines = await storage.get<Routine[]>(STORAGE_KEYS.WORKOUT_ROUTINES, []);
      setRecentRoutines((routines ?? []).slice(0, 3));
      
      const history = await storage.get<any[]>(STORAGE_KEYS.WORKOUT_HISTORY, []);
      setWorkoutHistory(history ?? []);
      
      const templatesData = await storage.get<WorkoutTemplate[]>(STORAGE_KEYS.WORKOUT_TEMPLATES, []);
      setTemplates(templatesData ?? []);
    } catch (error) {
      console.error('Failed to load workout data:', error);
    }
  };

  const startEmptyWorkout = () => {
    router.push('/workout');
  };

  const startRoutine = (routine: Routine) => {
    router.push({
      pathname: '/workout',
      params: { routineId: routine.id },
    });
  };

  const startTemplate = (template: WorkoutTemplate) => {
    router.push({
      pathname: '/workout',
      params: { templateId: template.id, templateName: template.name },
    });
  };

  const weekCount = workoutHistory.filter((w) => w.timestamp > Date.now() - 7 * 24 * 60 * 60 * 1000).length;
  const totalExercises = workoutHistory.reduce((acc, w) => acc + (w.exercises?.length || 0), 0);
  const card = [styles.card, { backgroundColor: c.card, borderColor: c.border }];
  const countText = (n: number) => `${n} exercise${n === 1 ? '' : 's'}`;

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: c.bg }]}
      contentContainerStyle={{
        paddingTop: Math.max(insets.top, 12) + space.sm,
        paddingBottom: space.xxl + insets.bottom,
        paddingLeft: Math.max(insets.left, space.lg),
        paddingRight: Math.max(insets.right, space.lg),
      }}>
      <View style={styles.column}>
        <View>
          <Text style={[styles.overline, { color: c.sub }]}>Workouts</Text>
          <Text accessibilityRole="header" style={[styles.title, { color: c.text }]}>Activity</Text>
        </View>

        <Pressable
          style={({ pressed }) => [styles.startButton, { backgroundColor: c.accent }, pressed && styles.pressed]}
          onPress={startEmptyWorkout}>
          <Text style={[styles.startText, { color: c.onAccent }]}>Start empty workout</Text>
        </Pressable>

        {recentRoutines.length > 0 && (
          <View style={styles.stack}>
            <Text style={[styles.sectionTitle, { color: c.text }]}>Quick start routines</Text>
            {recentRoutines.map((routine) => (
              <Pressable
                key={routine.id}
                style={({ pressed }) => [card, styles.rowCard, pressed && styles.pressed]}
                onPress={() => startRoutine(routine)}>
                <Text style={[styles.rowName, { color: c.text }]} numberOfLines={1}>{routine.name}</Text>
                <Text style={[styles.rowDetail, { color: c.sub }]}>{countText(routine.exercises.length)}</Text>
              </Pressable>
            ))}
          </View>
        )}

        {templates.length > 0 && (
          <View style={styles.stack}>
            <Text style={[styles.sectionTitle, { color: c.text }]}>Saved templates</Text>
            {templates.map((template) => (
              <Pressable
                key={template.id}
                style={({ pressed }) => [card, styles.rowCard, pressed && styles.pressed]}
                onPress={() => startTemplate(template)}>
                <Text style={[styles.rowName, { color: c.text }]} numberOfLines={1}>{template.name}</Text>
                <Text style={[styles.rowDetail, { color: c.sub }]}>{countText(template.exercises.length)}</Text>
              </Pressable>
            ))}
          </View>
        )}

        <View style={styles.stack}>
          <Pressable
            style={({ pressed }) => [card, styles.linkRow, pressed && styles.pressed]}
            onPress={() => router.push('/routines')}>
            <Text style={[styles.linkText, { color: c.text }]}>Manage routines</Text>
            <Text style={[styles.chevron, { color: c.faint }]}>›</Text>
          </Pressable>
          <Pressable
            style={({ pressed }) => [card, styles.linkRow, pressed && styles.pressed]}
            onPress={() => router.push('/history')}>
            <Text style={[styles.linkText, { color: c.text }]}>Workout history</Text>
            {workoutHistory.length > 0 && (
              <View style={[styles.badge, { backgroundColor: c.tonal }]}>
                <Text style={[styles.badgeText, { color: c.tonalText }]}>{workoutHistory.length}</Text>
              </View>
            )}
            <Text style={[styles.chevron, { color: c.faint }]}>›</Text>
          </Pressable>
        </View>

        {workoutHistory.length > 0 && (
          <View style={card}>
            <Text style={[styles.sectionTitle, { color: c.text }]}>This week</Text>
            <View style={styles.statsRow}>
              <View style={[styles.statBox, { backgroundColor: c.quiet }]}>
                <Text style={[styles.statValue, { color: c.text }]}>{weekCount}</Text>
                <Text style={[styles.statLabel, { color: c.sub }]}>Workouts</Text>
              </View>
              <View style={[styles.statBox, { backgroundColor: c.quiet }]}>
                <Text style={[styles.statValue, { color: c.text }]}>{totalExercises}</Text>
                <Text style={[styles.statLabel, { color: c.sub }]}>Total exercises</Text>
              </View>
            </View>
          </View>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  column: { width: '100%', maxWidth: 640, alignSelf: 'center', gap: space.xl + space.xs },
  stack: { gap: space.md },
  pressed: { opacity: 0.7 },
  overline: { fontSize: 13, fontWeight: '600', letterSpacing: 0.6, textTransform: 'uppercase' },
  title: { fontSize: 28, fontWeight: '700', letterSpacing: -0.5, marginTop: 2 },
  sectionTitle: { fontSize: 18, fontWeight: '700', letterSpacing: -0.2 },
  startButton: {
    minHeight: TOUCH + 12,
    borderRadius: radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.lg,
  },
  startText: { fontSize: 17, fontWeight: '700' },
  card: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, padding: space.lg + space.xs },
  rowCard: { gap: 2 },
  rowName: { fontSize: 16, fontWeight: '600' },
  rowDetail: { fontSize: 13 },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: TOUCH + 8, paddingVertical: space.md },
  linkText: { flex: 1, fontSize: 16, fontWeight: '600' },
  chevron: { fontSize: 24, lineHeight: 26 },
  badge: { minWidth: 28, paddingHorizontal: space.sm, paddingVertical: 2, borderRadius: radius.pill, alignItems: 'center' },
  badgeText: { fontSize: 12, fontWeight: '700' },
  statsRow: { flexDirection: 'row', gap: space.md, marginTop: space.md },
  statBox: { flex: 1, minWidth: 0, padding: space.lg, borderRadius: radius.md },
  statValue: { fontSize: 30, fontWeight: '800', letterSpacing: -0.8, fontVariant: ['tabular-nums'] },
  statLabel: { fontSize: 13, fontWeight: '600', marginTop: 2 },
});
