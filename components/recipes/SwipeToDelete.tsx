import { homeColors, space } from '@/components/home/theme';
import { feedback } from '@/utils/feedback';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { LayoutChangeEvent, Platform, Pressable, StyleSheet } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

/** Share of the row width the finger has to travel before letting go deletes. */
const DELETE_AT = 0.4;
/** A quick flick right deletes even before the threshold (px/s, and some travel). */
const FLING_VELOCITY = 800;
const FLING_MIN = 0.15;
/** Ignore a press that lands right after a drag (the release fires a click on web). */
const PRESS_GUARD_MS = 400;

const SPRING = { damping: 22, stiffness: 280, mass: 0.8 };

export type GuardPress = <A extends unknown[]>(fn: (...args: A) => void) => (...args: A) => void;

interface Props {
  isDark: boolean;
  /** What screen readers call the delete action, e.g. "Delete Chili". */
  deleteLabel: string;
  /** Hairline above the row (every row but the first in a group). */
  divider?: boolean;
  /** Slide in from the right on mount (after an undo). */
  animateIn?: boolean;
  /** Called once the row has slid away and collapsed. */
  onDelete: () => void;
  /**
   * The row. Wrap its press handlers in `guardPress` so letting go of a
   * swipe doesn't also count as a tap; `requestDelete` runs the same
   * animated delete (for the row's accessibility action).
   */
  children: (api: { guardPress: GuardPress; requestDelete: () => void; swiping: boolean }) => React.ReactNode;
}

/**
 * Hold and drag a row to the right to delete it, like queueing a song in
 * Spotify: a red "Delete" area opens up behind it; past 40% of the width (or
 * on a quick flick) letting go deletes, otherwise the row springs back.
 * Vertical scrolling stays with the page: the row only takes over after a
 * clear horizontal move, and on web `touch-action: pan-y` lets the browser
 * keep scrolling natively.
 */
export function SwipeToDelete({ isDark, deleteLabel, divider, animateIn, onDelete, children }: Props) {
  const c = homeColors(isDark);
  const tx = useSharedValue(animateIn ? 56 : 0);
  const appear = useSharedValue(animateIn ? 0 : 1);
  const width = useSharedValue(0);
  const height = useSharedValue(0);
  const armed = useSharedValue(false);
  const collapse = useSharedValue(0);
  const deleting = useSharedValue(false);

  const dragging = useRef(false);
  const lastDragEnd = useRef(0);
  // While the row is being dragged it shouldn't also look pressed
  const [swiping, setSwiping] = useState(false);

  useEffect(() => {
    if (!animateIn) return;
    tx.value = withSpring(0, SPRING);
    appear.value = withTiming(1, { duration: 200 });
  }, [animateIn, tx, appear]);

  const onLayout = useCallback(
    (e: LayoutChangeEvent) => {
      if (deleting.value) return;
      width.value = e.nativeEvent.layout.width;
      height.value = e.nativeEvent.layout.height;
    },
    [deleting, width, height],
  );

  const tick = useCallback(() => {
    feedback.selection();
  }, []);
  const dragStarted = useCallback(() => {
    dragging.current = true;
    setSwiping(true);
  }, []);
  const dragEnded = useCallback(() => {
    if (!dragging.current) return;
    dragging.current = false;
    lastDragEnd.current = Date.now();
    setSwiping(false);
  }, []);

  /** Slide off to the right, fold the row away, then report the delete. */
  const commit = useCallback(() => {
    'worklet';
    if (deleting.value) return;
    deleting.value = true;
    const w = width.value || 400;
    tx.value = withTiming(w, { duration: 160 }, (done) => {
      if (!done) return;
      collapse.value = withTiming(1, { duration: 200 }, (finished) => {
        if (finished) runOnJS(onDelete)();
      });
    });
  }, [deleting, width, tx, collapse, onDelete]);

  const pan = Gesture.Pan()
    // Only rightward, clearly horizontal drags; a vertical move hands it to the page
    .activeOffsetX([-10000, 14])
    .failOffsetY([-10, 10])
    .onStart(() => {
      runOnJS(dragStarted)();
    })
    .onUpdate((e) => {
      if (deleting.value) return;
      const x = Math.max(0, e.translationX);
      tx.value = x;
      const isArmed = x > width.value * DELETE_AT;
      if (isArmed !== armed.value) {
        armed.value = isArmed;
        if (isArmed) runOnJS(tick)();
      }
    })
    .onEnd((e) => {
      if (deleting.value) return;
      const fling = e.velocityX > FLING_VELOCITY && e.translationX > width.value * FLING_MIN;
      if (armed.value || fling) {
        runOnJS(tick)();
        commit();
      } else {
        armed.value = false;
        tx.value = withSpring(0, SPRING);
      }
    })
    .onFinalize(() => {
      if (!deleting.value && tx.value !== 0 && !armed.value) tx.value = withSpring(0, SPRING);
      runOnJS(dragEnded)();
    });

  const guardPress: GuardPress = useCallback(
    (fn) =>
      (...args) => {
        if (dragging.current || Date.now() - lastDragEnd.current < PRESS_GUARD_MS) return;
        fn(...args);
      },
    [],
  );

  const deleteNow = useCallback(() => {
    feedback.selection();
    commit();
  }, [commit]);

  const wrapStyle = useAnimatedStyle(() =>
    collapse.value === 0
      ? { opacity: appear.value }
      : { height: height.value * (1 - collapse.value), opacity: 1 - collapse.value },
  );
  const rowStyle = useAnimatedStyle(() => ({ transform: [{ translateX: tx.value }] }));
  const underStyle = useAnimatedStyle(() => ({ opacity: tx.value > 0.5 ? 1 : 0 }));
  const iconStyle = useAnimatedStyle(() => {
    const reveal = interpolate(tx.value, [0, 56], [0.6, 1], 'clamp');
    return {
      opacity: armed.value ? 1 : 0.85 * reveal,
      transform: [{ scale: withSpring(armed.value ? 1.12 : reveal * 0.9, SPRING) }],
    };
  });

  // The word only fades in once there's room for it next to the icon
  const labelStyle = useAnimatedStyle(() => ({
    opacity: armed.value ? 1 : interpolate(tx.value, [104, 140], [0, 1], 'clamp'),
  }));

  return (
    <Animated.View
      onLayout={onLayout}
      style={[
        styles.wrap,
        divider && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
        wrapStyle,
      ]}>
      <Animated.View
        style={[styles.under, { backgroundColor: c.dangerFill }, underStyle]}
        // Decorative: the delete is offered to assistive tech as an action
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        aria-hidden>
        <Animated.View style={[styles.underContent, iconStyle]}>
          <MaterialCommunityIcons name="trash-can-outline" size={22} color={c.onDanger} />
          <Animated.Text style={[styles.underText, { color: c.onDanger }, labelStyle]}>Delete</Animated.Text>
        </Animated.View>
      </Animated.View>

      <GestureDetector gesture={pan} touchAction="pan-y" userSelect="none">
        <Animated.View style={[{ backgroundColor: c.card }, rowStyle]}>{children({ guardPress, requestDelete: deleteNow, swiping })}</Animated.View>
      </GestureDetector>

      {/* Web screen readers can't swipe and ignore accessibilityActions: a
          visually hidden button does the same (kept out of the tab order). */}
      {Platform.OS === 'web' && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={deleteLabel}
          tabIndex={-1}
          onPress={deleteNow}
          style={styles.srOnly}
        />
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { overflow: 'hidden' },
  under: {
    ...StyleSheet.absoluteFillObject,
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: space.xl,
  },
  underContent: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  underText: { fontSize: 15, fontWeight: '700' },
  srOnly: {
    position: 'absolute',
    width: 1,
    height: 1,
    overflow: 'hidden',
    opacity: 0,
    left: 0,
    top: 0,
  },
});
