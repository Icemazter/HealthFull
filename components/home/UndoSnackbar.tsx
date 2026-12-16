import { homeColors, radius, space, TOUCH } from '@/components/home/theme';
import React, { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

interface Props {
  isDark: boolean;
  message: string;
  /** Changes for every new snackbar, so the timer restarts. */
  id: string | number;
  onUndo: () => void;
  onDismiss: () => void;
  durationMs?: number;
}

/** "Deleted “Chili” · Undo" at the bottom of the screen for a few seconds. */
export function UndoSnackbar({ isDark, message, id, onUndo, onDismiss, durationMs = 5000 }: Props) {
  const c = homeColors(isDark);
  const shown = useSharedValue(0);

  useEffect(() => {
    shown.value = 0;
    shown.value = withTiming(1, { duration: 180 });
    const t = setTimeout(onDismiss, durationMs);
    return () => clearTimeout(t);
    // Restart only for a new snackbar, not when the parent re-renders
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const style = useAnimatedStyle(() => ({
    opacity: shown.value,
    transform: [{ translateY: (1 - shown.value) * 16 }],
  }));

  return (
    <View pointerEvents="box-none" style={styles.layer}>
      <Animated.View
        style={[styles.bar, { backgroundColor: c.snack, borderColor: isDark ? c.border : 'transparent' }, style]}
        accessibilityLiveRegion="polite"
        role="status">
        <Text style={[styles.text, { color: c.snackText }]} numberOfLines={1}>
          {message}
        </Text>
        <Pressable
          onPress={onUndo}
          accessibilityRole="button"
          accessibilityLabel="Undo"
          hitSlop={8}
          style={({ pressed }) => [styles.undo, pressed && { opacity: 0.6 }]}>
          <Text style={[styles.undoText, { color: c.snackAction }]}>Undo</Text>
        </Pressable>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  layer: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'flex-end',
    alignItems: 'center',
    padding: space.lg,
  },
  bar: {
    width: '100%',
    maxWidth: 560,
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingLeft: space.lg,
    paddingRight: space.sm,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    boxShadow: '0 6px 20px rgba(0, 0, 0, 0.22)',
  },
  text: { flex: 1, minWidth: 0, fontSize: 15, fontWeight: '500' },
  undo: { minHeight: TOUCH, minWidth: TOUCH, paddingHorizontal: space.md, alignItems: 'center', justifyContent: 'center' },
  undoText: { fontSize: 15, fontWeight: '700' },
});
