import { Palette } from '@/constants/theme';
import React from 'react';
import { Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

/** Static calendar file in public/: three daily events, each with an alert. */
export const REMINDERS_ICS_PATH = '/reminders.ics';

const TIMES = [
  ['07:15', 'Morning weigh-in'],
  ['13:15', 'Log breakfast and lunch'],
  ['20:30', "Log today's food"],
] as const;

/**
 * Daily reminders via the phone's own Calendar: it notifies even while the
 * app is closed, with no server or push setup.
 */
export function RemindersCard({ isDark }: { isDark: boolean }) {
  const open = () => {
    if (Platform.OS === 'web') {
      // A new browsing context, so a home-screen web app isn't navigated away
      window.open(REMINDERS_ICS_PATH, '_blank');
    } else {
      Linking.openURL(`https://health-full.vercel.app${REMINDERS_ICS_PATH}`);
    }
  };

  return (
    <View style={[styles.card, isDark && styles.cardDark]}>
      <Text style={[styles.title, isDark && styles.titleDark]}>⏰ Daily reminders</Text>
      <Text style={[styles.body, isDark && styles.bodyDark]}>
        Adds three repeating events with alerts to your Calendar, so you get a nudge even when the app is closed.
      </Text>
      <View style={styles.times}>
        {TIMES.map(([time, label]) => (
          <View key={time} style={styles.timeRow}>
            <Text style={[styles.time, isDark && styles.titleDark]}>{time}</Text>
            <Text style={[styles.body, isDark && styles.bodyDark]}>{label}</Text>
          </View>
        ))}
      </View>
      <Pressable accessibilityRole="button" style={styles.btn} onPress={open}>
        <Text style={styles.btnText}>Add reminders to Calendar</Text>
      </Pressable>
      <Text style={[styles.note, isDark && styles.bodyDark]}>
        Tap “Add All” on the next screen. Change the times or delete them later in the Calendar app.
      </Text>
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
  body: { fontSize: 14, lineHeight: 20, color: '#4b5563' },
  bodyDark: { color: '#9ca3af' },
  times: { marginTop: 12, gap: 6 },
  timeRow: { flexDirection: 'row', gap: 12, alignItems: 'baseline' },
  time: { width: 48, fontSize: 15, fontWeight: '700', color: Palette.primary, fontVariant: ['tabular-nums'] },
  btn: { marginTop: 14, paddingVertical: 13, borderRadius: 12, alignItems: 'center', backgroundColor: Palette.primary },
  btnText: { color: '#fff', fontSize: 15, fontWeight: '700' },
  note: { marginTop: 10, fontSize: 12, color: '#6b7280' },
});
