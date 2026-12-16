import { Palette } from '@/constants/theme';
import { usePersistedState } from '@/hooks/use-persisted-state';
import {
  exportBackup,
  LAST_BACKUP_KEY,
  parseBackup,
  pickBackupFileText,
  restoreBackup,
  summarizeBackup,
} from '@/utils/backup';
import { feedback } from '@/utils/feedback';
import React, { useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

const DAY_MS = 24 * 60 * 60 * 1000;
export const BACKUP_STALE_DAYS = 7;

export function describeLastBackup(lastBackupAt: number | null): { text: string; stale: boolean } {
  if (!lastBackupAt) return { text: 'Never backed up', stale: true };
  const days = Math.floor((Date.now() - lastBackupAt) / DAY_MS);
  const text = days === 0 ? 'Last backup: today' : days === 1 ? 'Last backup: yesterday' : `Last backup: ${days} days ago`;
  return { text, stale: days >= BACKUP_STALE_DAYS };
}

export function DataBackupCard({ isDark }: { isDark: boolean }) {
  const [lastBackupAt] = usePersistedState<number | null>(LAST_BACKUP_KEY, null);
  const [busy, setBusy] = useState<'export' | 'import' | null>(null);
  const isWeb = Platform.OS === 'web';
  const status = describeLastBackup(lastBackupAt);

  const onExport = async () => {
    setBusy('export');
    try {
      await exportBackup();
    } catch (e: any) {
      await feedback.error(e?.message ?? 'Export failed.', 'Backup failed');
    } finally {
      setBusy(null);
    }
  };

  const onImport = async () => {
    const text = await pickBackupFileText();
    if (!text) return;
    let backup;
    try {
      backup = parseBackup(text);
    } catch (e: any) {
      return feedback.error(e?.message ?? 'Could not read that file.', 'Restore failed');
    }
    const s = summarizeBackup(backup.data);
    const made = new Date(backup.exportedAt).toLocaleString();
    feedback.confirm(
      'Restore backup?',
      `Backup from ${made}\n` +
        `${s.foodEntries} food entries, ${s.weighIns} weigh-ins, ${s.workouts} workouts, ${s.recipes} recipes` +
        (s.firstDate ? ` (since ${s.firstDate})` : '') +
        `.\n\nThis replaces the matching data currently in the app.`,
      async () => {
        setBusy('import');
        try {
          await restoreBackup(backup);
          await feedback.success('Your data has been restored.', 'Restored');
        } catch (e: any) {
          await feedback.error(e?.message ?? 'Restore failed.', 'Restore failed');
        } finally {
          setBusy(null);
        }
      },
    );
  };

  return (
    <View style={[styles.card, isDark && styles.cardDark]}>
      <Text style={[styles.title, isDark && styles.titleDark]}>💾 Backup & Restore</Text>
      <Text style={[styles.body, isDark && styles.bodyDark]}>
        Your data is stored only on this device. Save a backup to Files or iCloud Drive now and then, so you
        don&apos;t lose your history if the app is removed or you change phone.
      </Text>
      <View style={[styles.status, status.stale ? styles.statusStale : styles.statusOk]}>
        <Text style={[styles.statusText, status.stale ? styles.statusTextStale : styles.statusTextOk]}>
          {status.stale ? '⚠️ ' : '✅ '}
          {status.text}
        </Text>
      </View>
      <View style={styles.row}>
        <Pressable
          accessibilityRole="button"
          style={[styles.btn, styles.btnPrimary]}
          disabled={!!busy}
          onPress={onExport}>
          {busy === 'export' ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnPrimaryText}>Export backup</Text>}
        </Pressable>
        {isWeb && (
          <Pressable
            accessibilityRole="button"
            style={[styles.btn, styles.btnSecondary, isDark && styles.btnSecondaryDark]}
            disabled={!!busy}
            onPress={onImport}>
            {busy === 'import' ? (
              <ActivityIndicator color={Palette.primary} />
            ) : (
              <Text style={[styles.btnSecondaryText, isDark && styles.btnSecondaryTextDark]}>Restore…</Text>
            )}
          </Pressable>
        )}
      </View>
      <Text style={[styles.note, isDark && styles.bodyDark]}>Your OpenAI and Hevy API keys are not included.</Text>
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
  status: { marginTop: 14, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 10 },
  statusOk: { backgroundColor: 'rgba(22,163,74,0.12)' },
  statusStale: { backgroundColor: 'rgba(245,158,11,0.15)' },
  statusText: { fontSize: 14, fontWeight: '600' },
  statusTextOk: { color: '#15803d' },
  statusTextStale: { color: '#b45309' },
  row: { flexDirection: 'row', gap: 10, marginTop: 14 },
  btn: { flex: 1, paddingVertical: 13, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  btnPrimary: { backgroundColor: Palette.primary },
  btnPrimaryText: { color: '#fff', fontSize: 15, fontWeight: '700' },
  btnSecondary: { backgroundColor: '#eef4fb', borderWidth: 1, borderColor: '#cfe0f5' },
  btnSecondaryDark: { backgroundColor: '#111827', borderColor: '#1f2937' },
  btnSecondaryText: { color: Palette.primary, fontSize: 15, fontWeight: '700' },
  btnSecondaryTextDark: { color: '#60a5fa' },
  note: { marginTop: 10, fontSize: 12, color: '#6b7280' },
});
