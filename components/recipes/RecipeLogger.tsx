import { feedback } from '@/utils/feedback';
import { defaultMealForNow, MEAL_TYPES, MealType } from '@/utils/meals';
import {
  calculateMealPrepNutrition,
  gramsPerServing,
  Nutrients,
  nutritionForGrams,
  nutritionForServings,
  Recipe,
  recipeServings,
  recipeYieldGrams,
  roundNutrients,
} from '@/utils/recipes';
import React, { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fmt, recipeColors } from './theme';
import { selectAllOnFocus } from '@/utils/select-on-focus';

export interface RecipeLogData extends Nutrients {
  name: string;
  mealType: MealType;
}

interface Props {
  visible: boolean;
  recipe: Recipe;
  isDark?: boolean;
  onLog: (data: RecipeLogData) => void;
  onCancel: () => void;
  onEdit?: () => void;
}

type Mode = 'servings' | 'grams' | 'box';

const parse = (s: string) => {
  const n = parseFloat(String(s).replace(',', '.'));
  return Number.isFinite(n) ? n : NaN;
};

export function RecipeLogger({ visible, recipe, isDark = false, onLog, onCancel, onEdit }: Props) {
  const c = recipeColors(isDark);
  const insets = useSafeAreaInsets();
  const boxes = recipe.mealpreps ?? [];
  const [mode, setMode] = useState<Mode>('servings');
  const [servings, setServings] = useState('1');
  const [grams, setGrams] = useState('');
  const [boxId, setBoxId] = useState<string | null>(null);
  const [meal, setMeal] = useState<MealType>(defaultMealForNow());

  useEffect(() => {
    if (!visible) return;
    setMode(boxes.length ? 'box' : 'servings');
    setServings('1');
    setGrams(fmt(gramsPerServing(recipe)));
    setBoxId(boxes[0]?.id ?? null);
    setMeal(defaultMealForNow());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, recipe.id]);

  const box = boxes.find((b) => b.id === boxId) ?? null;
  const amount = mode === 'servings' ? parse(servings) : parse(grams);

  const nutrition: Nutrients | null = useMemo(() => {
    if (mode === 'box') return box ? calculateMealPrepNutrition(box) : null;
    if (!(amount > 0)) return null;
    return mode === 'servings' ? nutritionForServings(recipe, amount) : nutritionForGrams(recipe, amount);
  }, [mode, box, amount, recipe]);

  const label =
    mode === 'box'
      ? box?.label ?? ''
      : mode === 'servings'
      ? `${fmt(amount, 2)} serving${amount === 1 ? '' : 's'}`
      : `${fmt(amount)} g`;

  const log = () => {
    if (!nutrition) {
      return feedback.alert('Check the amount', mode === 'box' ? 'Pick a box.' : 'Enter an amount above 0.');
    }
    if (mode === 'grams' && amount > recipeYieldGrams(recipe) * 1.05) {
      return feedback.alert('That\'s more than the whole dish', `The recipe makes ${fmt(recipeYieldGrams(recipe))} g.`);
    }
    onLog({ name: `${recipe.name} (${label})`, ...roundNutrients(nutrition), mealType: meal });
  };

  const input = [styles.input, { backgroundColor: c.inputBg, color: c.text, borderColor: c.border }];
  const chip = (active: boolean) => [styles.chip, { backgroundColor: active ? c.chipActive : c.chip }];
  const chipText = (active: boolean) => [styles.chipText, { color: active ? '#fff' : c.text }];
  const modes: Mode[] = boxes.length ? ['servings', 'grams', 'box'] : ['servings', 'grams'];
  const modeLabel: Record<Mode, string> = { servings: 'Servings', grams: 'Weighed (g)', box: 'Meal-prep box' };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onCancel}>
      <View style={[styles.container, { backgroundColor: c.bg, paddingTop: insets.top }]}>
        <View style={[styles.header, { borderColor: c.border, backgroundColor: c.card }]}>
          <Pressable onPress={onCancel} hitSlop={12}>
            <Text style={[styles.headerBtn, { color: c.sub }]}>Cancel</Text>
          </Pressable>
          <Text style={[styles.headerTitle, { color: c.text }]} numberOfLines={1}>Log {recipe.name}</Text>
          {onEdit ? (
            <Pressable onPress={onEdit} hitSlop={12}>
              <Text style={[styles.headerBtn, { color: c.primary, textAlign: 'right' }]}>Edit</Text>
            </Pressable>
          ) : (
            <View style={{ minWidth: 60 }} />
          )}
        </View>

        <ScrollView contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 40 }]} keyboardShouldPersistTaps="handled">
          <View style={[styles.segment, { backgroundColor: c.chip }]}>
            {modes.map((m) => (
              <Pressable key={m} style={[styles.segBtn, mode === m && { backgroundColor: c.card }]} onPress={() => setMode(m)}>
                <Text style={[styles.segText, { color: mode === m ? c.text : c.sub }]}>{modeLabel[m]}</Text>
              </Pressable>
            ))}
          </View>

          {mode === 'servings' && (
            <>
              <Text style={[styles.hint, { color: c.sub }]}>
                Recipe makes {fmt(recipeServings(recipe), 1)} serving{recipeServings(recipe) === 1 ? '' : 's'}
                {recipeYieldGrams(recipe) ? ` (≈ ${fmt(gramsPerServing(recipe))} g each)` : ''}.
              </Text>
              <TextInput style={[input, styles.big]} value={servings} onChangeText={setServings} keyboardType="decimal-pad" {...selectAllOnFocus} accessibilityLabel="Servings" />
              <View style={styles.chips}>
                {[0.5, 1, 1.5, 2].map((v) => (
                  <Pressable key={v} style={chip(parse(servings) === v)} onPress={() => setServings(String(v))}>
                    <Text style={chipText(parse(servings) === v)}>{v === 0.5 ? '½' : v === 1.5 ? '1½' : v}</Text>
                  </Pressable>
                ))}
              </View>
            </>
          )}

          {mode === 'grams' && (
            <>
              <Text style={[styles.hint, { color: c.sub }]}>
                Weigh your plate of the finished dish.{' '}
                {recipe.cookedWeightInGrams
                  ? `Whole dish: ${fmt(recipe.cookedWeightInGrams)} g cooked.`
                  : `No cooked weight saved, so the raw total (${fmt(recipeYieldGrams(recipe))} g) is used — add it in Edit for accuracy.`}
              </Text>
              <View style={styles.gramsRow}>
                <TextInput style={[input, styles.big, { flex: 1, minWidth: 0 }]} value={grams} onChangeText={setGrams} keyboardType="decimal-pad" {...selectAllOnFocus} accessibilityLabel="Grams" />
                <Text style={[styles.unit, { color: c.sub }]}>g</Text>
              </View>
            </>
          )}

          {mode === 'box' && (
            <View style={styles.chips}>
              {boxes.map((b) => {
                const n = calculateMealPrepNutrition(b);
                return (
                  <Pressable key={b.id} style={[chip(b.id === boxId), styles.boxChip]} onPress={() => setBoxId(b.id)}>
                    <Text style={chipText(b.id === boxId)}>{b.label}</Text>
                    <Text style={[chipText(b.id === boxId), styles.boxSub]}>{fmt(n.calories)} kcal · {fmt(b.totalWeightInGrams)} g</Text>
                  </Pressable>
                );
              })}
            </View>
          )}

          <Text style={[styles.section, { color: c.text }]}>Meal</Text>
          <View style={styles.chips}>
            {MEAL_TYPES.map((m) => (
              <Pressable key={m} style={chip(meal === m)} onPress={() => setMeal(m)}>
                <Text style={chipText(meal === m)}>{m}</Text>
              </Pressable>
            ))}
          </View>

          <View style={[styles.preview, { backgroundColor: c.card, borderColor: c.border }]}>
            <Text style={[styles.previewKcal, { color: c.text }]}>{nutrition ? fmt(nutrition.calories) : '–'} kcal</Text>
            {nutrition && (
              <Text style={{ color: c.sub }}>
                Protein {fmt(nutrition.protein, 1)} g · Carbs {fmt(nutrition.carbs, 1)} g · Fat {fmt(nutrition.fat, 1)} g · Fiber {fmt(nutrition.fiber, 1)} g
              </Text>
            )}
          </View>

          <Pressable style={[styles.logBtn, { backgroundColor: c.primary, opacity: nutrition ? 1 : 0.5 }]} onPress={log} accessibilityRole="button">
            <Text style={styles.logText}>{nutrition ? `Log ${label} · ${fmt(nutrition.calories)} kcal` : 'Log'}</Text>
          </Pressable>
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerBtn: { fontSize: 17, minWidth: 60 },
  headerTitle: { fontSize: 17, fontWeight: '700', flex: 1, textAlign: 'center' },
  body: { padding: 16, gap: 10 },
  segment: { flexDirection: 'row', borderRadius: 12, padding: 3 },
  segBtn: { flex: 1, paddingVertical: 9, borderRadius: 10, alignItems: 'center' },
  segText: { fontSize: 14, fontWeight: '700' },
  hint: { fontSize: 14, lineHeight: 20, marginTop: 6 },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 11, fontSize: 16 },
  big: { fontSize: 28, fontWeight: '700' },
  gramsRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  unit: { fontSize: 20, fontWeight: '600' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingVertical: 9, paddingHorizontal: 16, borderRadius: 20 },
  chipText: { fontSize: 15, fontWeight: '600' },
  boxChip: { borderRadius: 12, paddingVertical: 10 },
  boxSub: { fontSize: 12, fontWeight: '500', marginTop: 2 },
  section: { fontSize: 16, fontWeight: '800', marginTop: 12 },
  preview: { marginTop: 12, padding: 16, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, gap: 4 },
  previewKcal: { fontSize: 28, fontWeight: '800' },
  logBtn: { marginTop: 8, borderRadius: 14, paddingVertical: 16, alignItems: 'center' },
  logText: { color: '#fff', fontSize: 17, fontWeight: '700' },
});
