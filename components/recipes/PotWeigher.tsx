import { usePersistedState } from '@/hooks/use-persisted-state';
import { newId } from '@/utils/recipes';
import { STORAGE_KEYS } from '@/utils/storage';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { fmt, recipeColors } from './theme';

export interface CookingPot {
  id: string;
  name: string;
  /** Empty weight in grams */
  grams: number;
  lastUsed: number;
}

const parse = (s: string) => {
  const n = parseFloat(String(s).replace(',', '.'));
  return Number.isFinite(n) ? n : NaN;
};

/** Remember a pot (by its empty weight), most recently used first, at most 8. */
export function rememberPot(pots: CookingPot[], grams: number, name: string, now = Date.now()): CookingPot[] {
  const existing = pots.find((p) => Math.abs(p.grams - grams) < 0.5);
  const label = name.trim();
  const pot: CookingPot = existing
    ? { ...existing, name: label || existing.name, lastUsed: now }
    : { id: newId('pot'), name: label || `Pot ${pots.length + 1}`, grams, lastUsed: now };
  return [pot, ...pots.filter((p) => p.id !== pot.id)].slice(0, 8);
}

/**
 * Cooked weight without emptying the pot: weigh pot + food, subtract the
 * empty pot. Empty weights are remembered, so next time it's one weigh-in.
 */
export function PotWeigher({ isDark, onUse }: { isDark: boolean; onUse: (grams: number) => void }) {
  const c = recipeColors(isDark);
  const [pots, setPots] = usePersistedState<CookingPot[]>(STORAGE_KEYS.COOKING_POTS, []);
  const [open, setOpen] = useState(false);
  const [full, setFull] = useState('');
  const [empty, setEmpty] = useState('');
  const [name, setName] = useState('');

  const fullG = parse(full);
  const emptyG = parse(empty);
  const food = fullG - emptyG;
  const valid = fullG > 0 && emptyG >= 0 && food > 0 && fullG <= 50000;
  const known = pots.find((p) => Math.abs(p.grams - emptyG) < 0.5);
  const input = [styles.input, { backgroundColor: c.inputBg, color: c.text, borderColor: c.border }];

  const openWeigher = () => {
    const recent = [...pots].sort((a, b) => b.lastUsed - a.lastUsed)[0];
    if (recent && !empty) setEmpty(fmt(recent.grams));
    setOpen(true);
  };

  const use = () => {
    if (!valid) return;
    setPots(rememberPot(pots, emptyG, name));
    onUse(Math.round(food));
    setOpen(false);
    setFull('');
    setName('');
  };

  if (!open) {
    return (
      <Pressable style={[styles.toggle, { backgroundColor: c.chip }]} onPress={openWeigher} accessibilityRole="button">
        <Text style={[styles.toggleText, { color: c.text }]}>🍲 Weigh it in the pot</Text>
      </Pressable>
    );
  }

  return (
    <View style={[styles.box, { backgroundColor: c.cardAlt, borderColor: c.border }]} accessibilityLabel="Weigh it in the pot">
      <View style={styles.headRow}>
        <Text style={[styles.title, { color: c.text }]}>Weigh it in the pot</Text>
        <Pressable onPress={() => setOpen(false)} hitSlop={10} accessibilityLabel="Close pot weigher">
          <Text style={[styles.close, { color: c.sub }]}>✕</Text>
        </Pressable>
      </View>

      {pots.length > 0 && (
        <View style={styles.chips}>
          {pots.map((p) => {
            const on = known?.id === p.id;
            return (
              <View key={p.id} style={[styles.chip, { backgroundColor: on ? c.chipActive : c.card, borderColor: on ? c.chipActive : c.border }]}>
                <Pressable onPress={() => setEmpty(fmt(p.grams))} accessibilityRole="button" accessibilityLabel={`Use ${p.name}, ${fmt(p.grams)} grams`}>
                  <Text style={[styles.chipText, { color: on ? '#fff' : c.text }]}>
                    {p.name} · {fmt(p.grams)} g
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => setPots(pots.filter((x) => x.id !== p.id))}
                  hitSlop={8}
                  accessibilityLabel={`Forget ${p.name}`}>
                  <Text style={[styles.chipX, { color: on ? '#fff' : c.faint }]}>✕</Text>
                </Pressable>
              </View>
            );
          })}
        </View>
      )}

      <View style={styles.row}>
        <View style={styles.field}>
          <Text style={[styles.label, { color: c.sub }]}>Pot with food</Text>
          <TextInput
            style={input}
            value={full}
            onChangeText={setFull}
            keyboardType="decimal-pad"
            placeholder="e.g. 3050"
            placeholderTextColor={c.faint}
            accessibilityLabel="Pot with food in grams"
          />
        </View>
        <Text style={[styles.minus, { color: c.sub }]}>−</Text>
        <View style={styles.field}>
          <Text style={[styles.label, { color: c.sub }]}>Empty pot</Text>
          <TextInput
            style={input}
            value={empty}
            onChangeText={setEmpty}
            keyboardType="decimal-pad"
            placeholder="e.g. 1200"
            placeholderTextColor={c.faint}
            accessibilityLabel="Empty pot in grams"
          />
        </View>
      </View>

      {emptyG > 0 && !known && (
        <TextInput
          style={[input, styles.name]}
          value={name}
          onChangeText={(t) => setName(t.slice(0, 24))}
          placeholder="Name this pot (optional), e.g. Big pot"
          placeholderTextColor={c.faint}
          accessibilityLabel="Pot name"
        />
      )}

      <Pressable
        style={[styles.use, { backgroundColor: c.primary, opacity: valid ? 1 : 0.4 }]}
        onPress={use}
        disabled={!valid}
        accessibilityRole="button">
        <Text style={styles.useText}>{valid ? `Use ${fmt(food)} g of food` : 'Enter both weights'}</Text>
      </Pressable>
      <Text style={[styles.hint, { color: c.sub }]}>
        {pots.length
          ? 'Your pots are remembered, so next time you only weigh the full pot.'
          : 'Weigh the empty pot once; it is remembered for next time.'}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  toggle: { borderRadius: 12, minHeight: 44, alignItems: 'center', justifyContent: 'center', marginTop: 10 },
  toggleText: { fontSize: 15, fontWeight: '600' },
  box: { borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, padding: 14, marginTop: 10, gap: 10 },
  headRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: 15, fontWeight: '700' },
  close: { fontSize: 16, fontWeight: '700', paddingHorizontal: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 999, borderWidth: 1, paddingVertical: 8, paddingLeft: 12, paddingRight: 10 },
  chipText: { fontSize: 14, fontWeight: '600' },
  chipX: { fontSize: 12, fontWeight: '700' },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  field: { flex: 1, minWidth: 0, gap: 4 },
  label: { fontSize: 12, fontWeight: '600' },
  minus: { fontSize: 20, fontWeight: '700', paddingBottom: 10 },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, minWidth: 0 },
  name: { fontSize: 15 },
  use: { borderRadius: 12, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  useText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  hint: { fontSize: 12.5, lineHeight: 18 },
});
