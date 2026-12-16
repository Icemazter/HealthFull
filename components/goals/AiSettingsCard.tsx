import { Palette } from '@/constants/theme';
import { usePersistedState } from '@/hooks/use-persisted-state';
import { activeCredential, AiProvider, checkGeminiKey } from '@/utils/ai';
import { STORAGE_KEYS } from '@/utils/storage';
import React, { useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

const GEMINI_KEY_URL = 'https://aistudio.google.com/app/apikey';

/** Choose Gemini or OpenAI for AI logging, photo analysis and suggestions. */
export function AiSettingsCard({ isDark }: { isDark: boolean }) {
  const [provider, setProvider] = usePersistedState<AiProvider | null>(STORAGE_KEYS.AI_PROVIDER, null);
  const [geminiKey, setGeminiKey] = usePersistedState<string>(STORAGE_KEYS.GEMINI_API_KEY, '');
  const [openaiKey, setOpenaiKey] = usePersistedState<string>(STORAGE_KEYS.OPENAI_API_KEY, '');
  const [check, setCheck] = useState<{ busy?: boolean; ok?: string; error?: string }>({});

  const shown: AiProvider = provider ?? (openaiKey && !geminiKey ? 'openai' : 'gemini');
  const active = activeCredential({ provider, geminiKey, openaiKey });
  const key = shown === 'gemini' ? geminiKey : openaiKey;
  const setKey = (v: string) => {
    setCheck({});
    (shown === 'gemini' ? setGeminiKey : setOpenaiKey)(v.trim());
  };

  const test = async () => {
    setCheck({ busy: true });
    try {
      const model = await checkGeminiKey(geminiKey);
      setCheck({ ok: `Key works · using ${model}` });
    } catch (e) {
      setCheck({ error: (e as Error).message });
    }
  };

  const ink = [s.ink, isDark && s.inkDark];
  const sub = [s.sub, isDark && s.subDark];

  return (
    <View style={[s.card, isDark && s.cardDark]} accessibilityLabel="AI settings">
      <Text style={[s.title, isDark && s.inkDark]}>🤖 AI Settings</Text>
      <Text style={sub}>
        Powers “AI log”, photo analysis and meal suggestions. Your key is stored only on this phone, and photos go
        straight from your phone to the provider.
      </Text>

      <View style={[s.segment, isDark && s.segmentDark]} accessibilityRole="radiogroup">
        {(['gemini', 'openai'] as AiProvider[]).map((p) => {
          const on = shown === p;
          return (
            <Pressable
              key={p}
              onPress={() => {
                setCheck({});
                setProvider(p);
              }}
              style={[s.segItem, on && s.segOn, on && isDark && s.segOnDark]}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              aria-checked={on}>
              <Text style={[s.segText, isDark && s.subDark, on && ink]}>{p === 'gemini' ? 'Gemini' : 'OpenAI'}</Text>
              <Text style={[s.segSub, isDark && s.subDark]}>{p === 'gemini' ? 'free key' : 'paid'}</Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={[s.label, ink]}>{shown === 'gemini' ? 'Gemini API key' : 'OpenAI API key'}</Text>
      <TextInput
        value={key}
        onChangeText={setKey}
        placeholder={shown === 'gemini' ? 'AIza…' : 'sk-…'}
        placeholderTextColor={isDark ? '#666' : '#9ca3af'}
        secureTextEntry
        autoCapitalize="none"
        autoCorrect={false}
        style={[s.input, isDark && s.inputDark]}
        accessibilityLabel={shown === 'gemini' ? 'Gemini API key' : 'OpenAI API key'}
      />

      {shown === 'gemini' ? (
        <>
          <View style={s.row}>
            <Pressable onPress={() => Linking.openURL(GEMINI_KEY_URL)} style={[s.quiet, isDark && s.quietDark]} accessibilityRole="link">
              <Text style={[s.quietText, isDark && s.linkDark]}>Get a free key ↗</Text>
            </Pressable>
            <Pressable
              onPress={test}
              disabled={!geminiKey || check.busy}
              style={[s.quiet, isDark && s.quietDark, !geminiKey && { opacity: 0.4 }]}
              accessibilityRole="button">
              {check.busy ? <ActivityIndicator size="small" color={Palette.primary} /> : <Text style={[s.quietText, isDark && s.linkDark]}>Test key</Text>}
            </Pressable>
          </View>
          <Text style={[sub, s.small]}>
            At aistudio.google.com sign in with your Google account and tap “Create API key”. Your Gemini app
            subscription doesn’t cover the API, but the free tier is plenty for logging meals. On the free tier Google may
            use what you send to improve its products.
          </Text>
        </>
      ) : (
        <Text style={[sub, s.small]}>Get a key at platform.openai.com. Usage is billed to your OpenAI account.</Text>
      )}

      {check.ok ? <Text style={[s.status, { color: '#16a34a' }]}>✓ {check.ok}</Text> : null}
      {check.error ? <Text style={[s.status, { color: '#dc2626' }]}>{check.error}</Text> : null}
      {!check.ok && !check.error ? (
        <Text style={[s.status, { color: active ? '#16a34a' : isDark ? '#9ca3af' : '#6b7280' }]}>
          {active ? `✓ AI features use ${active.provider === 'gemini' ? 'Gemini' : 'OpenAI'}` : 'No key yet: AI features are off'}
        </Text>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  card: { margin: 16, marginBottom: 0, padding: 20, backgroundColor: Palette.white, borderRadius: 20, borderWidth: 1, borderColor: '#e6e9ef' },
  cardDark: { backgroundColor: '#141a24', borderColor: '#232c3a' },
  title: { fontSize: 19, fontWeight: '700', color: '#0f172a', marginBottom: 10 },
  ink: { color: '#0f172a' },
  inkDark: { color: '#f3f4f6' },
  sub: { fontSize: 14, lineHeight: 20, color: '#4b5563' },
  subDark: { color: '#9ca3af' },
  small: { fontSize: 12.5, lineHeight: 18, marginTop: 10 },
  segment: { flexDirection: 'row', backgroundColor: '#f1f3f7', borderRadius: 12, padding: 3, marginTop: 16 },
  segmentDark: { backgroundColor: '#1b2230' },
  segItem: { flex: 1, paddingVertical: 8, borderRadius: 10, alignItems: 'center' },
  segOn: { backgroundColor: '#fff', shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 4, shadowOffset: { width: 0, height: 1 } },
  segOnDark: { backgroundColor: '#2a3344' },
  segText: { fontSize: 15, fontWeight: '700', color: '#6b7280' },
  segSub: { fontSize: 11, color: '#6b7280', marginTop: 1 },
  label: { fontSize: 14, fontWeight: '600', marginTop: 16, marginBottom: 6 },
  input: { backgroundColor: '#f1f3f7', borderRadius: 12, paddingVertical: 12, paddingHorizontal: 14, fontSize: 16, color: '#0f172a', borderWidth: 1, borderColor: '#e6e9ef' },
  inputDark: { backgroundColor: '#1b2230', borderColor: '#232c3a', color: '#f3f4f6' },
  row: { flexDirection: 'row', gap: 10, marginTop: 12 },
  quiet: { flex: 1, minHeight: 44, borderRadius: 12, backgroundColor: 'rgba(0,102,204,0.08)', alignItems: 'center', justifyContent: 'center' },
  quietDark: { backgroundColor: 'rgba(122,180,255,0.12)' },
  quietText: { color: Palette.primary, fontWeight: '700', fontSize: 15 },
  linkDark: { color: '#7ab4ff' },
  status: { marginTop: 12, fontSize: 14, fontWeight: '600' },
});
