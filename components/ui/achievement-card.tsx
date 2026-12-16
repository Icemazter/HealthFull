import { homeColors, radius, space } from '@/components/home/theme';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

interface AchievementCardProps {
  emoji: string;
  title: string;
  description: string;
  unlocked: boolean;
  isDark: boolean;
  progress?: number;
  total?: number;
}

export const AchievementCard = React.memo(
  ({ emoji, title, description, unlocked, isDark, progress, total }: AchievementCardProps) => {
    const c = homeColors(isDark);
    const percent = progress && total ? Math.min(100, Math.round((progress / total) * 100)) : 0;

    return (
      <View
        style={[
          styles.card,
          { backgroundColor: c.card, borderColor: c.border },
          !unlocked && styles.locked,
        ]}>
        <View style={[styles.emojiContainer, { backgroundColor: unlocked ? c.tonal : c.quiet }]}>
          <Text style={styles.emoji}>{emoji}</Text>
        </View>
        <View style={styles.content}>
          <View style={styles.titleRow}>
            <Text style={[styles.title, { color: c.text }]} numberOfLines={1}>
              {title}
            </Text>
            {unlocked && <Text style={[styles.done, { color: c.accentText }]}>Unlocked</Text>}
          </View>
          <Text style={[styles.description, { color: c.sub }]}>{description}</Text>
          {progress !== undefined && total !== undefined && (
            <View style={styles.progressRow}>
              <View style={[styles.progressBar, { backgroundColor: c.track }]}>
                <View
                  style={[
                    styles.progressFill,
                    { width: `${Math.min(percent, 100)}%`, backgroundColor: c.accent },
                  ]}
                />
              </View>
              <Text style={[styles.progressText, { color: c.faint }]}>
                {Math.min(progress, total)}/{total}
              </Text>
            </View>
          )}
        </View>
      </View>
    );
  },
  (prev, next) =>
    prev.emoji === next.emoji &&
    prev.title === next.title &&
    prev.unlocked === next.unlocked &&
    prev.isDark === next.isDark &&
    prev.progress === next.progress &&
    prev.total === next.total
);

AchievementCard.displayName = 'AchievementCard';

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: space.md + 2,
  },
  locked: { opacity: 0.6 },
  emojiContainer: { width: 48, height: 48, borderRadius: 24, justifyContent: 'center', alignItems: 'center' },
  emoji: { fontSize: 24 },
  content: { flex: 1, minWidth: 0 },
  titleRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: space.sm },
  title: { fontSize: 15, fontWeight: '700', flexShrink: 1 },
  done: { fontSize: 12, fontWeight: '700' },
  description: { fontSize: 13, marginTop: 1 },
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.sm },
  progressBar: { flex: 1, height: 6, borderRadius: 3, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 3 },
  progressText: { fontSize: 12, fontVariant: ['tabular-nums'] },
});
