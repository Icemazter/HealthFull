import { AchievementCard } from '@/components/ui/achievement-card';
import { AdherenceHeatmap } from '@/components/progress/AdherenceHeatmap';
import { WeeklyAverages } from '@/components/progress/WeeklyAverages';
import { homeColors, radius, space } from '@/components/home/theme';
import { useAppTheme } from '@/hooks/use-theme';
import { loggingStreak } from '@/utils/daily-status';
import { storage, STORAGE_KEYS } from '@/utils/storage';
import { useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

interface Achievement {
  id: string;
  title: string;
  description: string;
  emoji: string;
  unlocked: boolean;
  progress?: number;
  total?: number;
}

export default function ProgressScreen() {
  const insets = useSafeAreaInsets();
  const { isDark } = useAppTheme();
  const c = homeColors(isDark);
  const [achievements, setAchievements] = useState<Achievement[]>([]);
  const [stats, setStats] = useState({
    totalFoodsLogged: 0,
    currentStreak: 0,
  });
  const [foodHistory, setFoodHistory] = useState<any[]>([]);
  const [calorieGoal, setCalorieGoal] = useState(2000);

  // Reload whenever the tab gains focus so newly logged food shows up
  useFocusEffect(
    useCallback(() => {
      loadProgress();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])
  );

  const loadProgress = async () => {
    try {
      const foodData = await storage.get<any[]>(STORAGE_KEYS.FOOD_ENTRIES, []) ?? [];
      const macroGoals = await storage.get<any>(STORAGE_KEYS.MACRO_GOALS, { calories: 2000 });
      
      setFoodHistory(foodData);
      setCalorieGoal(Number(macroGoals?.calories ?? 2000) || 2000);
      
      const { streak: currentStreak } = loggingStreak(foodData, Date.now());

      const achievementsList: Achievement[] = [
        {
          id: 'first-scan',
          title: 'First Scan',
          description: 'Scan your first product',
          emoji: '📸',
          unlocked: foodData.length >= 1,
        },
        {
          id: '7-day-streak',
          title: '7 Day Streak',
          description: 'Log food 7 days in a row',
          emoji: '🔥',
          unlocked: currentStreak >= 7,
          progress: currentStreak,
          total: 7,
        },
        {
          id: '30-day-streak',
          title: '30 Day Streak',
          description: 'Log food 30 days in a row',
          emoji: '💥',
          unlocked: currentStreak >= 30,
          progress: currentStreak,
          total: 30,
        },
        {
          id: '60-day-streak',
          title: '60 Day Streak',
          description: 'Log food 60 days in a row',
          emoji: '⭐',
          unlocked: currentStreak >= 60,
          progress: currentStreak,
          total: 60,
        },
        {
          id: '90-day-streak',
          title: '90 Day Streak',
          description: 'Log food 90 days in a row',
          emoji: '👑',
          unlocked: currentStreak >= 90,
          progress: currentStreak,
          total: 90,
        },
      ];
      
      setAchievements(achievementsList);
      setStats({
        totalFoodsLogged: foodData.length,
        currentStreak,
      });
    } catch (error) {
      console.error('Failed to load progress:', error);
    }
  };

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
          <Text style={[styles.overline, { color: c.sub }]}>Overview</Text>
          <Text accessibilityRole="header" style={[styles.title, { color: c.text }]}>Progress</Text>
        </View>

        {/* Stats Overview */}
        <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
          <Text style={[styles.sectionTitle, { color: c.text }]}>Your stats</Text>
          <View style={styles.statsGrid}>
            <View style={[styles.statBox, { backgroundColor: c.quiet }]}>
              <Text style={[styles.statValue, { color: c.text }]}>{stats.totalFoodsLogged}</Text>
              <Text style={[styles.statLabel, { color: c.sub }]}>Foods logged</Text>
            </View>
            <View style={[styles.statBox, { backgroundColor: c.quiet }]}>
              <Text style={[styles.statValue, { color: c.text }]}>{stats.currentStreak}</Text>
              <Text style={[styles.statLabel, { color: c.sub }]}>Day logging streak</Text>
            </View>
          </View>
        </View>

        {/* Achievements */}
        <View style={styles.stack}>
          <View style={styles.sectionHeader}>
            <Text style={[styles.sectionTitle, { color: c.text }]}>Achievements</Text>
            <Text style={[styles.achievementCount, { color: c.sub }]}>
              {achievements.filter(a => a.unlocked).length} / {achievements.length} unlocked
            </Text>
          </View>
          {achievements.map((achievement) => (
            <AchievementCard
              key={achievement.id}
              emoji={achievement.emoji}
              title={achievement.title}
              description={achievement.description}
              unlocked={achievement.unlocked}
              isDark={isDark}
              progress={achievement.progress}
              total={achievement.total}
            />
          ))}
        </View>

        {/* Nutrition insights */}
        {foodHistory.length > 0 && (
          <>
            <WeeklyAverages isDark={isDark} foodHistory={foodHistory} calorieGoal={calorieGoal} />
            <AdherenceHeatmap isDark={isDark} foodHistory={foodHistory} calorieGoal={calorieGoal} />
          </>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  column: { width: '100%', maxWidth: 640, alignSelf: 'center', gap: space.xl + space.xs },
  stack: { gap: space.md },
  overline: { fontSize: 13, fontWeight: '600', letterSpacing: 0.6, textTransform: 'uppercase' },
  title: { fontSize: 28, fontWeight: '700', letterSpacing: -0.5, marginTop: 2 },
  card: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, padding: space.lg + space.xs },
  sectionHeader: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: space.md },
  sectionTitle: { fontSize: 18, fontWeight: '700', letterSpacing: -0.2 },
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md, marginTop: space.md },
  statBox: {
    flexGrow: 1,
    flexBasis: '40%',
    minWidth: 0,
    padding: space.lg,
    borderRadius: radius.md,
  },
  statValue: { fontSize: 30, fontWeight: '800', letterSpacing: -0.8, fontVariant: ['tabular-nums'] },
  statLabel: { fontSize: 13, fontWeight: '600', marginTop: 2 },
  achievementCount: { fontSize: 13, fontWeight: '600' },
});
