import { BASIC_INGREDIENTS } from '@/constants/basic-ingredients';
import { getFoodLibrary, LibraryFood, rememberFood, searchFoods } from '@/utils/food-library';
import { feedback } from '@/utils/feedback';
import { gramsPerServing, Nutrients, nutritionPer100Cooked, Recipe, scaleNutrients } from '@/utils/recipes';
import React, { ReactNode, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { fmt, recipeColors } from '@/components/recipes/theme';
import { selectAllOnFocus } from '@/utils/select-on-focus';

interface Candidate {
  key: string;
  name: string;
  per100: Nutrients;
  unit: 'g' | 'ml';
  servingSize?: number;
  source: 'library' | 'basic' | 'recipe';
  lastUsed?: number;
  uses?: number;
  recipeId?: string;
  /** Recipes without a cooked weight are counted by raw weight */
  noCookedWeight?: boolean;
}

export interface PickedFood {
  name: string;
  per100: Nutrients;
  amount: number;
  unit: 'g' | 'ml';
  /** Quick add: per100 holds the totals and amount is 100 */
  quick?: boolean;
  /** Picked one of your recipes (amount = grams of the finished dish) */
  recipeId?: string;
}

interface Props {
  isDark: boolean;
  title: string;
  confirmLabel: string;
  closeLabel?: string;
  onPick: (food: PickedFood) => void;
  onClose: () => void;
  onScan?: () => void;
  /** Allow logging plain totals without per-100g values (quick add) */
  allowQuickAdd?: boolean;
  /** Extra controls shown above the confirm button (e.g. meal picker) */
  extra?: ReactNode;
  /** Absolute overlay (inside another modal) instead of filling the parent */
  overlay?: boolean;
  /** Your recipes, offered by cooked weight (e.g. 200 g of meat sauce) */
  recipes?: Recipe[];
}

const BASICS: Candidate[] = BASIC_INGREDIENTS.map((b) => ({
  key: `basic:${b.name}`,
  name: b.name,
  per100: { calories: b.calories, protein: b.protein, carbs: b.carbs, fat: b.fat, fiber: b.fiber },
  unit: 'g',
  servingSize: b.defaultWeight,
  source: 'basic',
}));

const fromLibrary = (f: LibraryFood): Candidate => ({
  key: f.id,
  name: f.name,
  per100: f.per100,
  unit: f.unit,
  servingSize: f.servingSize,
  source: 'library',
  lastUsed: f.lastUsed,
  uses: f.uses,
});

const fromRecipe = (r: Recipe): Candidate => ({
  key: `recipe:${r.id}`,
  name: r.name,
  per100: nutritionPer100Cooked(r),
  unit: 'g',
  servingSize: Math.round(gramsPerServing(r)),
  source: 'recipe',
  lastUsed: r.lastModified,
  recipeId: r.id,
  noCookedWeight: !(r.cookedWeightInGrams && r.cookedWeightInGrams > 0),
});

const parse = (s: string) => {
  const n = parseFloat(String(s).replace(',', '.'));
  return Number.isFinite(n) ? n : NaN;
};

/**
 * Find a food: search your foods + basics, scan a barcode, or type a label.
 * Everything is per 100 g; you choose the amount. Used for logging and for
 * recipe ingredients.
 */
export function FoodPicker({
  isDark,
  title,
  confirmLabel,
  closeLabel = 'Close',
  onPick,
  onClose,
  onScan,
  allowQuickAdd = false,
  extra,
  overlay = false,
  recipes,
}: Props) {
  const c = recipeColors(isDark);
  const [library, setLibrary] = useState<Candidate[]>([]);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<Candidate | null>(null);
  const [grams, setGrams] = useState('');
  // Shown as the hint and used when nothing is typed
  const [defaultGrams, setDefaultGrams] = useState(100);
  const [manual, setManual] = useState(false);
  const [m, setM] = useState({ name: '', calories: '', protein: '', carbs: '', fat: '', fiber: '', grams: '100' });
  const [quick, setQuick] = useState(false);

  useEffect(() => {
    getFoodLibrary().then((list) => setLibrary(list.map(fromLibrary)));
  }, []);

  const results = useMemo(() => {
    const lib = searchFoods(library, query);
    const libNames = new Set(lib.map((f) => f.name.toLowerCase()));
    const basics = searchFoods(BASICS, query).filter((b) => !libNames.has(b.name.toLowerCase()));
    const rec = searchFoods((recipes ?? []).map(fromRecipe), query).slice(0, 20);
    return { lib: lib.slice(0, 40), basics, rec };
  }, [library, query, recipes]);

  const choose = (cand: Candidate) => {
    feedback.selection();
    setSelected(cand);
    setGrams('');
    setDefaultGrams(Math.round((cand.servingSize ?? 100) * 10) / 10);
  };

  const amount = grams.trim() === '' ? defaultGrams : parse(grams);
  const preview = selected && amount > 0 ? scaleNutrients(selected.per100, amount / 100) : null;

  const addSelected = async () => {
    if (!selected) return;
    if (!(amount > 0) || amount > 10000) {
      return feedback.alert('Check the amount', `Enter how many ${selected.unit} you use (1-10000).`);
    }
    onPick({ name: selected.name, per100: selected.per100, amount, unit: selected.unit, recipeId: selected.recipeId });
    if (selected.source === 'library') {
      rememberFood({ name: selected.name, per100: selected.per100, unit: selected.unit, servingSize: selected.servingSize });
    }
  };

  const addManual = async () => {
    const name = m.name.trim();
    const per100: Nutrients = {
      calories: parse(m.calories),
      protein: parse(m.protein) || 0,
      carbs: parse(m.carbs) || 0,
      fat: parse(m.fat) || 0,
      fiber: parse(m.fiber) || 0,
    };
    if (quick) {
      // Quick add: the numbers are the totals eaten
      if (!(per100.calories > 0)) return feedback.alert('Calories needed', 'Enter the calories you ate.');
      if ([per100.protein, per100.carbs, per100.fat, per100.fiber].some((x) => x < 0)) {
        return feedback.alert('Check the numbers', 'Nutrients cannot be negative.');
      }
      return onPick({ name: name || 'Quick add', per100, amount: 100, unit: 'g', quick: true });
    }
    const g = parse(m.grams);
    if (!name) return feedback.alert('Name needed', 'Give the food a name.');
    if (!(per100.calories >= 0)) return feedback.alert('Calories needed', 'Enter calories per 100 g from the label.');
    if ([per100.protein, per100.carbs, per100.fat, per100.fiber].some((x) => x < 0)) {
      return feedback.alert('Check the label', 'Nutrients cannot be negative.');
    }
    if (per100.protein + per100.carbs + per100.fat > 100.5) {
      return feedback.alert('Check the label', 'Protein + carbs + fat can\'t exceed 100 g per 100 g. Did you enter per-serving values?');
    }
    if (!(g > 0) || g > 10000) return feedback.alert('Check the amount', 'Enter how many grams you use (1-10000).');
    onPick({ name, per100, amount: g, unit: 'g' });
    await rememberFood({ name, per100, unit: 'g' });
  };

  const input = [styles.input, { backgroundColor: c.inputBg, color: c.text, borderColor: c.border }];

  // ---- amount step -------------------------------------------------------
  if (selected) {
    const chips = Array.from(new Set([selected.servingSize, 50, 100, 150, 200].filter((x): x is number => !!x && x > 0)));
    return (
      <View style={[overlay ? styles.sheet : styles.fill, { backgroundColor: c.bg }]}>
        <View style={[styles.header, { borderColor: c.border }]}>
          <Pressable onPress={() => setSelected(null)} hitSlop={12} accessibilityLabel="Back to ingredient list">
            <Text style={[styles.headerBtn, { color: c.primary }]}>‹ Back</Text>
          </Pressable>
          <Text style={[styles.headerTitle, { color: c.text }]} numberOfLines={1}>How much?</Text>
          <View style={{ width: 60 }} />
        </View>
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          <Text style={[styles.foodTitle, { color: c.text }]}>{selected.name}</Text>
          <Text style={[styles.sub, { color: c.sub }]}>
            Per 100 {selected.unit}: {fmt(selected.per100.calories)} kcal · P {fmt(selected.per100.protein, 1)} · C{' '}
            {fmt(selected.per100.carbs, 1)} · F {fmt(selected.per100.fat, 1)}
          </Text>
          {selected.source === 'recipe' && (
            <Text style={[styles.sub, { color: c.sub }]}>
              {selected.noCookedWeight
                ? 'Weigh the finished dish. This recipe has no cooked weight yet, so its raw total is used: add the cooked weight to it for accuracy.'
                : 'Weigh the finished dish, e.g. the sauce you put in the box. Updates when you change the recipe.'}
            </Text>
          )}
          <View style={styles.amountRow}>
            <TextInput
              style={[input, styles.amountInput]}
              value={grams}
              onChangeText={setGrams}
              keyboardType="decimal-pad"
              autoFocus
              placeholder={fmt(defaultGrams, 1)}
              placeholderTextColor={c.sub}
              {...selectAllOnFocus}
              accessibilityLabel={`Amount in ${selected.unit}`}
              onSubmitEditing={addSelected}
            />
            <Text style={[styles.unit, { color: c.sub }]}>{selected.unit}</Text>
          </View>
          <View style={styles.chips}>
            {chips.map((g) => (
              <Pressable
                key={g}
                onPress={() => setGrams(fmt(g, 1))}
                style={[styles.chip, { backgroundColor: amount === g ? c.chipActive : c.chip }]}>
                <Text style={{ color: amount === g ? '#fff' : c.text, fontWeight: '600' }}>
                  {g === selected.servingSize && selected.source === 'basic' ? `${fmt(g)} ${selected.unit} (typical)` : `${fmt(g)} ${selected.unit}`}
                </Text>
              </Pressable>
            ))}
          </View>
          {preview && (
            <View style={[styles.preview, { backgroundColor: c.card, borderColor: c.border }]}>
              <Text style={[styles.previewKcal, { color: c.text }]}>{fmt(preview.calories)} kcal</Text>
              <Text style={{ color: c.sub }}>
                Protein {fmt(preview.protein, 1)} g · Carbs {fmt(preview.carbs, 1)} g · Fat {fmt(preview.fat, 1)} g
              </Text>
            </View>
          )}
          {extra}
          <Pressable style={[styles.primaryBtn, { backgroundColor: c.primary }]} onPress={addSelected} accessibilityRole="button">
            <Text style={styles.primaryBtnText}>{confirmLabel}</Text>
          </Pressable>
        </ScrollView>
      </View>
    );
  }

  // ---- manual entry ------------------------------------------------------
  if (manual) {
    const field = (key: keyof typeof m, label: string, placeholder = '0') => (
      <View style={styles.fieldHalf}>
        <Text style={[styles.label, { color: c.sub }]}>{label}</Text>
        <TextInput
          style={input}
          value={m[key]}
          onChangeText={(v) => setM((s) => ({ ...s, [key]: v }))}
          keyboardType="decimal-pad"
          placeholder={placeholder}
          placeholderTextColor={c.faint}
          accessibilityLabel={label}
        />
      </View>
    );
    return (
      <View style={[overlay ? styles.sheet : styles.fill, { backgroundColor: c.bg }]}>
        <View style={[styles.header, { borderColor: c.border }]}>
          <Pressable onPress={() => setManual(false)} hitSlop={12}>
            <Text style={[styles.headerBtn, { color: c.primary }]}>‹ Back</Text>
          </Pressable>
          <Text style={[styles.headerTitle, { color: c.text }]}>From the label</Text>
          <View style={{ width: 60 }} />
        </View>
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          <Text style={[styles.label, { color: c.sub }]}>Name</Text>
          <TextInput
            style={input}
            value={m.name}
            onChangeText={(v) => setM((s) => ({ ...s, name: v }))}
            placeholder={quick ? 'Optional, e.g. Restaurant lunch' : 'e.g. Crushed tomatoes'}
            placeholderTextColor={c.faint}
            autoFocus
            accessibilityLabel="Food name"
          />
          {allowQuickAdd && (
            <View style={[styles.segment, { backgroundColor: c.chip }]}>
              {[false, true].map((q) => (
                <Pressable key={String(q)} style={[styles.segBtn, quick === q && { backgroundColor: c.card }]} onPress={() => setQuick(q)}>
                  <Text style={[styles.segText, { color: quick === q ? c.text : c.sub }]}>{q ? 'Quick add totals' : 'Per 100 g label'}</Text>
                </Pressable>
              ))}
            </View>
          )}
          <Text style={[styles.section, { color: c.text }]}>{quick ? 'What you ate (totals)' : 'Per 100 g (as on the label)'}</Text>
          <View style={styles.grid}>
            {field('calories', 'Calories (kcal)')}
            {field('protein', 'Protein (g)')}
            {field('carbs', 'Carbs (g)')}
            {field('fat', 'Fat (g)')}
            {field('fiber', 'Fiber (g)')}
            {!quick && field('grams', 'Amount (g)', '100')}
          </View>
          {!quick && <Text style={[styles.sub, { color: c.sub, marginTop: 8 }]}>Saved to your foods so you can reuse it.</Text>}
          {extra}
          <Pressable style={[styles.primaryBtn, { backgroundColor: c.primary }]} onPress={addManual} accessibilityRole="button">
            <Text style={styles.primaryBtnText}>{confirmLabel}</Text>
          </Pressable>
        </ScrollView>
      </View>
    );
  }

  // ---- list --------------------------------------------------------------
  const row = (cand: Candidate) => (
    <Pressable
      key={cand.key}
      onPress={() => choose(cand)}
      style={({ pressed }) => [styles.row, { backgroundColor: pressed ? c.cardAlt : c.card, borderColor: c.border }]}
      accessibilityRole="button"
      accessibilityLabel={`Choose ${cand.name}`}>
      <View style={{ flex: 1 }}>
        <Text style={[styles.rowName, { color: c.text }]} numberOfLines={1}>{cand.name}</Text>
        <Text style={[styles.rowSub, { color: c.sub }]}>
          {fmt(cand.per100.calories)} kcal · {fmt(cand.per100.protein, 1)} g protein per 100 {cand.unit}
          {cand.source === 'recipe' ? (cand.noCookedWeight ? ' · no cooked weight yet' : ' cooked') : ''}
        </Text>
      </View>
      <Text style={[styles.plus, { color: c.primary }]}>＋</Text>
    </Pressable>
  );

  return (
    <View style={[overlay ? styles.sheet : styles.fill, { backgroundColor: c.bg }]}>
      <View style={[styles.header, { borderColor: c.border }]}>
        <Pressable onPress={onClose} hitSlop={12} accessibilityLabel={closeLabel}>
          <Text style={[styles.headerBtn, { color: c.primary }]}>{closeLabel}</Text>
        </Pressable>
        <Text style={[styles.headerTitle, { color: c.text }]}>{title}</Text>
        <View style={{ width: 60 }} />
      </View>
      <View style={styles.searchWrap}>
        <TextInput
          style={[input, styles.search]}
          value={query}
          onChangeText={setQuery}
          placeholder={recipes?.length ? 'Search your recipes, foods and basics' : 'Search your foods and basics'}
          placeholderTextColor={c.faint}
          autoCorrect={false}
          clearButtonMode="while-editing"
          accessibilityLabel="Search ingredients"
        />
        <View style={styles.actions}>
          {onScan && (
            <Pressable style={[styles.actionBtn, { backgroundColor: c.primary }]} onPress={onScan} accessibilityRole="button">
              <Text style={styles.primaryBtnText}>📷 Scan barcode</Text>
            </Pressable>
          )}
          <Pressable
            style={[styles.actionBtn, { backgroundColor: c.chip }]}
            onPress={() => {
              setM((s) => ({ ...s, name: query.trim() }));
              setManual(true);
            }}
            accessibilityRole="button">
            <Text style={[styles.actionText, { color: c.text }]}>{allowQuickAdd ? '✏️ Label / quick add' : '✏️ From label'}</Text>
          </Pressable>
        </View>
      </View>
      <ScrollView contentContainerStyle={styles.listBody} keyboardShouldPersistTaps="handled">
        {results.rec.length > 0 && <Text style={[styles.section, { color: c.sub }]}>YOUR RECIPES</Text>}
        {results.rec.map(row)}
        {results.lib.length > 0 && <Text style={[styles.section, { color: c.sub }]}>YOUR FOODS</Text>}
        {results.lib.map(row)}
        {results.basics.length > 0 && <Text style={[styles.section, { color: c.sub }]}>BASICS</Text>}
        {results.basics.map(row)}
        {results.lib.length === 0 && results.basics.length === 0 && results.rec.length === 0 && (
          <View style={styles.empty}>
            <Text style={{ color: c.sub, textAlign: 'center' }}>No match for “{query}”.</Text>
            <Pressable
              style={[styles.primaryBtn, { backgroundColor: c.primary }]}
              onPress={() => {
                setM((s) => ({ ...s, name: query.trim() }));
                setManual(true);
              }}>
              <Text style={styles.primaryBtnText}>Enter “{query.trim()}” from the label</Text>
            </Pressable>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: { ...StyleSheet.absoluteFillObject, zIndex: 10 },
  fill: { flex: 1 },
  segment: { flexDirection: 'row', borderRadius: 12, padding: 3, marginTop: 14 },
  segBtn: { flex: 1, paddingVertical: 9, borderRadius: 10, alignItems: 'center' },
  segText: { fontSize: 14, fontWeight: '700' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerBtn: { fontSize: 17, fontWeight: '600', width: 60 },
  headerTitle: { fontSize: 17, fontWeight: '700', flex: 1, textAlign: 'center' },
  searchWrap: { paddingHorizontal: 16, paddingTop: 12, gap: 10 },
  search: { fontSize: 16 },
  actions: { flexDirection: 'row', gap: 10 },
  actionBtn: { flex: 1, borderRadius: 12, paddingVertical: 12, alignItems: 'center' },
  actionText: { fontSize: 15, fontWeight: '700' },
  listBody: { padding: 16, paddingBottom: 60, gap: 8 },
  section: { fontSize: 12, fontWeight: '700', letterSpacing: 0.6, marginTop: 8, marginBottom: 2 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
  },
  rowName: { fontSize: 16, fontWeight: '600' },
  rowSub: { fontSize: 13, marginTop: 2 },
  plus: { fontSize: 22, fontWeight: '600', marginLeft: 10 },
  empty: { paddingVertical: 24, gap: 12 },
  body: { padding: 20, paddingBottom: 60 },
  foodTitle: { fontSize: 22, fontWeight: '800' },
  sub: { fontSize: 14, marginTop: 4, lineHeight: 20 },
  amountRow: { flexDirection: 'row', alignItems: 'center', marginTop: 20, gap: 10 },
  amountInput: { flex: 1, minWidth: 0, fontSize: 28, fontWeight: '700', paddingVertical: 12 },
  unit: { fontSize: 20, fontWeight: '600', width: 36 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  chip: { paddingVertical: 8, paddingHorizontal: 14, borderRadius: 20 },
  preview: { marginTop: 18, padding: 14, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, gap: 4 },
  previewKcal: { fontSize: 22, fontWeight: '800' },
  primaryBtn: { marginTop: 20, borderRadius: 14, paddingVertical: 15, alignItems: 'center' },
  primaryBtnText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  label: { fontSize: 13, fontWeight: '600', marginBottom: 6, marginTop: 10 },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 11, fontSize: 16 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 12 },
  fieldHalf: { width: '47%', flexGrow: 1 },
});
