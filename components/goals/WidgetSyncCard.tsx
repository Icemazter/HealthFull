import { Palette } from '@/constants/theme';
import { usePersistedState } from '@/hooks/use-persisted-state';
import { feedback } from '@/utils/feedback';
import { disableWidgetSync, enableWidgetSync, syncWidgetNow, WIDGET_SYNC_KEY, WidgetSyncState } from '@/utils/widget-sync';
import React, { useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

const ago = (t: number) => {
  const m = Math.round((Date.now() - t) / 60000);
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 48 * 60 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`;
};

export function describeSync(state: WidgetSyncState | null): { text: string; ok: boolean } {
  if (!state?.enabled) return { text: 'Off', ok: false };
  switch (state.lastError) {
    case 'storage-not-configured':
      return {
        text: state.lastErrorDetail
          ? `Storage not recognised. Your site has: ${state.lastErrorDetail}`
          : 'Waiting for storage: your site has no database settings yet. Connect it in Vercel → Storage, then redeploy.',
        ok: false,
      };
    case 'storage-error':
      return { text: `Storage refused the update (${state.lastErrorDetail || 'unknown'}), will retry`, ok: false };
    case 'network':
      return { text: 'Offline, will retry when the app opens', ok: false };
    case 'forbidden':
      return { text: 'This code belongs to another device. Turn off and on to get a new one.', ok: false };
    case 'server':
      return { text: `The server had a problem${state.lastErrorDetail ? ` (${state.lastErrorDetail})` : ''}, will retry`, ok: false };
  }
  return state.lastSentAt ? { text: `Synced ${ago(state.lastSentAt)}`, ok: true } : { text: 'Not synced yet', ok: false };
}

export function WidgetSyncCard({ isDark }: { isDark: boolean }) {
  const [state] = usePersistedState<WidgetSyncState | null>(WIDGET_SYNC_KEY, null);
  const [busy, setBusy] = useState(false);
  const status = describeSync(state);
  const on = !!state?.enabled;

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    if (!state) return;
    try {
      await navigator.clipboard.writeText(state.id);
      feedback.success('Widget code copied');
    } catch {
      feedback.alert('Copy the code', state.id);
    }
  };

  return (
    <View style={[styles.card, isDark && styles.cardDark]}>
      <Text style={[styles.title, isDark && styles.titleDark]}>📱 Home Screen widget</Text>
      <Text style={[styles.body, isDark && styles.bodyDark]}>
        Shows calories and protein left, your streak and today&apos;s reminder on your Home Screen. When on, the app sends
        that daily summary to your HealthFull site. Food names and weight stay on this phone.
      </Text>

      {on && (
        <>
          <View style={[styles.status, status.ok ? styles.statusOk : styles.statusWait]}>
            <Text style={[styles.statusText, status.ok ? styles.statusTextOk : styles.statusTextWait]}>{status.text}</Text>
          </View>
          <Text style={[styles.label, isDark && styles.bodyDark]}>Widget code</Text>
          <Text selectable accessibilityLabel="Widget code" style={[styles.code, isDark && styles.codeDark]}>
            {state!.id}
          </Text>
        </>
      )}

      <View style={styles.row}>
        {on ? (
          <>
            {Platform.OS === 'web' && (
              <Pressable accessibilityRole="button" style={[styles.btn, styles.btnPrimary]} onPress={copy}>
                <Text style={styles.btnPrimaryText}>Copy code</Text>
              </Pressable>
            )}
            <Pressable
              accessibilityRole="button"
              style={[styles.btn, styles.btnSecondary, isDark && styles.btnSecondaryDark]}
              disabled={busy}
              onPress={() => run(() => syncWidgetNow({ force: true }))}>
              {busy ? <ActivityIndicator color={Palette.primary} /> : <Text style={[styles.btnSecondaryText, isDark && styles.btnSecondaryTextDark]}>Sync now</Text>}
            </Pressable>
          </>
        ) : (
          <Pressable accessibilityRole="button" style={[styles.btn, styles.btnPrimary]} disabled={busy} onPress={() => run(enableWidgetSync)}>
            {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnPrimaryText}>Turn on widget sync</Text>}
          </Pressable>
        )}
      </View>
      {on && (
        <Pressable accessibilityRole="button" onPress={() => run(disableWidgetSync)} style={styles.linkBtn}>
          <Text style={styles.link}>Turn off</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { margin: 16, marginBottom: 0, padding: 20, backgroundColor: Palette.white, borderRadius: 20, borderWidth: 1, borderColor: '#e6e9ef' },
  cardDark: { backgroundColor: '#141a24', borderColor: '#232c3a' },
  title: { fontSize: 19, fontWeight: '700', color: '#0f172a', marginBottom: 10 },
  titleDark: { color: '#f3f4f6' },
  body: { fontSize: 14, lineHeight: 20, color: '#4b5563' },
  bodyDark: { color: '#9ca3af' },
  status: { marginTop: 14, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 10 },
  statusOk: { backgroundColor: 'rgba(22,163,74,0.12)' },
  statusWait: { backgroundColor: 'rgba(245,158,11,0.15)' },
  statusText: { fontSize: 14, fontWeight: '600' },
  statusTextOk: { color: '#15803d' },
  statusTextWait: { color: '#b45309' },
  label: { marginTop: 14, fontSize: 12, fontWeight: '600', color: '#6b7280', textTransform: 'uppercase', letterSpacing: 0.5 },
  code: {
    marginTop: 6,
    padding: 12,
    borderRadius: 10,
    backgroundColor: '#f3f4f6',
    color: '#111827',
    fontSize: 15,
    fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }),
  },
  codeDark: { backgroundColor: '#111827', color: '#e5e7eb' },
  row: { flexDirection: 'row', gap: 10, marginTop: 14 },
  btn: { flex: 1, paddingVertical: 13, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  btnPrimary: { backgroundColor: Palette.primary },
  btnPrimaryText: { color: '#fff', fontSize: 15, fontWeight: '700' },
  btnSecondary: { backgroundColor: '#eef4fb', borderWidth: 1, borderColor: '#cfe0f5' },
  btnSecondaryDark: { backgroundColor: '#111827', borderColor: '#1f2937' },
  btnSecondaryText: { color: Palette.primary, fontSize: 15, fontWeight: '700' },
  btnSecondaryTextDark: { color: '#60a5fa' },
  linkBtn: { alignSelf: 'center', marginTop: 12, padding: 6 },
  link: { color: '#6b7280', fontSize: 14, textDecorationLine: 'underline' },
});
