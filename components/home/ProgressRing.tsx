import React from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';

interface Props {
  size: number;
  thickness: number;
  /** 0..1 */
  progress: number;
  color: string;
  trackColor: string;
  children?: React.ReactNode;
}

/**
 * A circular progress ring drawn with plain Views (no SVG dependency): two
 * clipped half-rings rotate into view, with round caps at both ends.
 */
export function ProgressRing({ size, thickness, progress, color, trackColor, children }: Props) {
  const p = Number.isFinite(progress) ? Math.max(0, Math.min(1, progress)) : 0;
  const deg = p * 360;
  const half = size / 2;

  const ring: ViewStyle = {
    position: 'absolute',
    top: 0,
    width: size,
    height: size,
    borderRadius: half,
    borderWidth: thickness,
  };
  // Top + right borders coloured = a half ring; rotated 45° it is the right half
  const halfRing = (rotate: number, left: number): ViewStyle => ({
    ...ring,
    left,
    borderTopColor: color,
    borderRightColor: color,
    borderBottomColor: 'transparent',
    borderLeftColor: 'transparent',
    transform: [{ rotate: `${rotate}deg` }],
  });

  // Round caps: one at 12 o'clock, one at the end of the arc
  const r = half - thickness / 2;
  const rad = (deg * Math.PI) / 180;
  const cap = (x: number, y: number): ViewStyle => ({
    position: 'absolute',
    width: thickness,
    height: thickness,
    borderRadius: thickness / 2,
    backgroundColor: color,
    left: x - thickness / 2,
    top: y - thickness / 2,
  });

  return (
    <View style={{ width: size, height: size }}>
      <View style={[ring, { left: 0, borderColor: trackColor }]} />
      {deg > 0 && (
        <View style={[styles.clip, { left: half, width: half, height: size }]}>
          <View style={halfRing(225 + Math.min(deg, 180), -half)} />
        </View>
      )}
      {deg > 180 && (
        <View style={[styles.clip, { left: 0, width: half, height: size }]}>
          <View style={halfRing(45 + (deg - 180), 0)} />
        </View>
      )}
      {deg > 0 && deg < 360 && (
        <>
          <View style={cap(half, thickness / 2)} />
          <View style={cap(half + r * Math.sin(rad), half - r * Math.cos(rad))} />
        </>
      )}
      <View style={styles.center}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  clip: { position: 'absolute', top: 0, overflow: 'hidden' },
  center: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
});
