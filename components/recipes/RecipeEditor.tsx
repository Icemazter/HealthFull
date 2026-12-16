import { feedback } from '@/utils/feedback';
import {
  gramsPerServing,
  makeIngredient,
  MealPrep,
  nutritionPer100Cooked,
  nutritionPerServing,
  rawWeight,
  Recipe,
  recipeAsIngredient,
  RecipeIngredient,
  recipeServings,
  recipeTotals,
  setIngredientGrams,
  usableAsIngredient,
} from '@/utils/recipes';
import { PotWeigher } from './PotWeigher';
import React, { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FoodPicker } from '@/components/food/FoodPicker';
import { MealPrepCreator } from './MealPrepCreator';
import { fmt, recipeColors } from './theme';
import { selectAllOnFocus } from '@/utils/select-on-focus';

interface Props {
  visible: boolean;
  recipe: Recipe;
  isNew: boolean;
  isDark: boolean;
  /** All saved recipes: any of them can be an ingredient (e.g. a sauce in a lunchbox) */
  recipes?: Recipe[];
  /** Open the ingredient picker straight away (e.g. returning from a scan) */
  openPicker?: boolean;
  onSave: (recipe: Recipe) => void;
  onClose: () => void;
  onDelete?: (recipeId: string) => void;
  /** Parent navigates to the scanner; the draft is handed over so nothing is lost */
  onScanIngredient: (draft: Recipe) => void;
}

const parse = (s: string) => {
  const n = parseFloat(String(s).replace(',', '.'));
  return Number.isFinite(n) ? n : NaN;
};

export function RecipeEditor({ visible, recipe, isNew, isDark, recipes = [], openPicker, onSave, onClose, onDelete, onScanIngredient }: Props) {
  const c = recipeColors(isDark);
  const insets = useSafeAreaInsets();
  const [draft, setDraft] = useState<Recipe>(recipe);
  const [gramText, setGramText] = useState<Record<string, string>>({});
  const [cookedText, setCookedText] = useState('');
  const [picking, setPicking] = useState(false);
  const [showBoxes, setShowBoxes] = useState(false);

  // Load the recipe whenever the editor opens or the parent hands over a new draft
  useEffect(() => {
    if (!visible) return;
    setDraft(recipe);
    setGramText({});
    setCookedText(recipe.cookedWeightInGrams ? fmt(recipe.cookedWeightInGrams) : '');
    setPicking(!!openPicker);
  }, [visible, recipe, openPicker]);

  const dirty = JSON.stringify(draft) !== JSON.stringify(recipe) || isNew;
  const totals = useMemo(() => recipeTotals(draft), [draft]);
  const perServing = useMemo(() => nutritionPerServing(draft), [draft]);
  const per100 = useMemo(() => nutritionPer100Cooked(draft), [draft]);
  const servings = recipeServings(draft);
  const raw = rawWeight(draft);
  const subRecipes = useMemo(() => usableAsIngredient(recipes, draft.id), [recipes, draft.id]);

  const updateIngredients = (ingredients: RecipeIngredient[]) => {
    setDraft((d) => ({
      ...d,
      ingredients,
      totalWeightInGrams: ingredients.reduce((s, i) => s + i.weightInGrams, 0),
      // Boxes were split from the old ingredient amounts
      mealpreps: undefined,
    }));
  };

  const addIngredient = (ing: RecipeIngredient) => {
    updateIngredients([...draft.ingredients, ing]);
    feedback.selection();
    setPicking(false);
  };

  const removeIngredient = (ing: RecipeIngredient) => {
    feedback.confirm('Remove ingredient', `Remove ${ing.name} from this recipe?`, () => {
      updateIngredients(draft.ingredients.filter((i) => i.id !== ing.id));
    });
  };

  const changeGrams = (ing: RecipeIngredient, text: string) => {
    setGramText((t) => ({ ...t, [ing.id]: text }));
    const g = parse(text);
    if (g >= 0 && g <= 10000) {
      updateIngredients(draft.ingredients.map((i) => (i.id === ing.id ? setIngredientGrams(i, g) : i)));
    }
  };

  const setServings = (n: number) => {
    const v = Math.min(50, Math.max(1, Math.round(n * 2) / 2));
    setDraft((d) => ({ ...d, servings: v }));
    feedback.selection();
  };

  const changeCooked = (text: string) => {
    setCookedText(text);
    const g = parse(text);
    setDraft((d) => ({ ...d, cookedWeightInGrams: g > 0 ? g : undefined }));
  };

  const save = () => {
    const name = draft.name.trim();
    if (!name) return feedback.alert('Name your recipe', 'Give the recipe a name so you can find it later.');
    if (draft.ingredients.length === 0) return feedback.alert('No ingredients yet', 'Add at least one ingredient.');
    if (draft.ingredients.some((i) => !(i.weightInGrams > 0))) {
      return feedback.alert('Check amounts', 'Every ingredient needs an amount above 0 g.');
    }
    onSave({ ...draft, name });
  };

  const close = () => {
    if (!dirty || (isNew && draft.ingredients.length === 0 && !draft.name.trim())) return onClose();
    feedback.confirm('Discard changes?', 'Your changes to this recipe will be lost.', onClose);
  };

  const sorted = draft.ingredients; // keep the order the user added them
  const input = [styles.input, { backgroundColor: c.inputBg, color: c.text, borderColor: c.border }];
  const boxes = draft.mealpreps?.length ?? 0;

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={close}>
      <View style={[styles.container, { backgroundColor: c.bg, paddingTop: insets.top }]}>
        <View style={[styles.header, { borderColor: c.border, backgroundColor: c.card }]}>
          <Pressable onPress={close} hitSlop={12} accessibilityLabel="Close recipe">
            <Text style={[styles.headerBtn, { color: c.sub }]}>Cancel</Text>
          </Pressable>
          <Text style={[styles.headerTitle, { color: c.text }]}>{isNew ? 'New recipe' : 'Edit recipe'}</Text>
          <Pressable onPress={save} hitSlop={12} accessibilityRole="button" accessibilityLabel="Save recipe">
            <Text style={[styles.headerBtn, styles.headerSave, { color: c.primary }]}>Save</Text>
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 40 }]} keyboardShouldPersistTaps="handled">
          <TextInput
            style={[input, styles.nameInput]}
            value={draft.name}
            onChangeText={(name) => setDraft((d) => ({ ...d, name: name.slice(0, 60) }))}
            placeholder="Recipe name, e.g. Chicken curry"
            placeholderTextColor={c.faint}
            autoCapitalize="sentences"
            accessibilityLabel="Recipe name"
          />

          {/* Summary */}
          <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
            <Text style={[styles.cardLabel, { color: c.sub }]}>PER SERVING{servings > 1 ? ` (1 of ${fmt(servings, 1)})` : ''}</Text>
            <Text style={[styles.kcal, { color: c.text }]}>{fmt(perServing.calories)} kcal</Text>
            <View style={styles.macros}>
              {(
                [
                  ['Protein', perServing.protein],
                  ['Carbs', perServing.carbs],
                  ['Fat', perServing.fat],
                  ['Fiber', perServing.fiber],
                ] as const
              ).map(([label, v]) => (
                <View key={label} style={[styles.macro, { backgroundColor: c.cardAlt }]}>
                  <Text style={[styles.macroVal, { color: c.text }]}>{fmt(v, 1)} g</Text>
                  <Text style={[styles.macroLabel, { color: c.sub }]}>{label}</Text>
                </View>
              ))}
            </View>
            <Text style={[styles.summaryLine, { color: c.sub }]}>
              Whole recipe {fmt(totals.calories)} kcal · {fmt(raw)} g raw
              {draft.cookedWeightInGrams ? ` · ${fmt(draft.cookedWeightInGrams)} g cooked` : ''}
              {draft.ingredients.length ? ` · ${fmt(per100.calories)} kcal/100 g` : ''}
            </Text>
          </View>

          {/* Ingredients */}
          <Text style={[styles.section, { color: c.text }]}>Ingredients</Text>
          {sorted.length === 0 && (
            <Text style={[styles.hint, { color: c.sub }]}>
              Add what goes in the pot with raw weights. Search basics, reuse foods you&apos;ve scanned, or scan a
              package. For a lunchbox, add your saved sauce or stew by its cooked weight, plus e.g. dry pasta.
            </Text>
          )}
          {sorted.map((ing) => (
            <View key={ing.id} style={[styles.ingRow, { backgroundColor: c.card, borderColor: c.border }]}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.ingName, { color: c.text }]} numberOfLines={2}>{ing.name}</Text>
                <Text style={[styles.ingSub, { color: c.sub }]}>
                  {ing.recipeId ? '🍲 Your recipe, cooked · ' : ''}
                  {fmt(ing.calories)} kcal · P {fmt(ing.protein, 1)} g
                </Text>
              </View>
              <TextInput
                style={[input, styles.gramInput]}
                value={gramText[ing.id] ?? fmt(ing.weightInGrams, 1)}
                onChangeText={(t) => changeGrams(ing, t)}
                onBlur={() => setGramText((t) => {
                  const { [ing.id]: _drop, ...rest } = t;
                  return rest;
                })}
                keyboardType="decimal-pad"
                {...selectAllOnFocus}
                accessibilityLabel={`Grams of ${ing.name}`}
              />
              <Text style={[styles.gramUnit, { color: c.sub }]}>g</Text>
              <Pressable onPress={() => removeIngredient(ing)} hitSlop={10} accessibilityLabel={`Remove ${ing.name}`}>
                <Text style={[styles.remove, { color: c.danger }]}>✕</Text>
              </Pressable>
            </View>
          ))}
          <View style={styles.addRow}>
            <Pressable style={[styles.addBtn, { backgroundColor: c.primary }]} onPress={() => setPicking(true)} accessibilityRole="button">
              <Text style={styles.addBtnText}>＋ Add ingredient</Text>
            </Pressable>
            <Pressable
              style={[styles.addBtn, styles.scanBtn, { backgroundColor: c.chip }]}
              onPress={() => onScanIngredient(draft)}
              accessibilityRole="button"
              accessibilityLabel="Scan an ingredient barcode">
              <Text style={[styles.addBtnText, { color: c.text }]}>📷 Scan</Text>
            </Pressable>
          </View>

          {/* Yield */}
          <Text style={[styles.section, { color: c.text }]}>Makes</Text>
          <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
            <View style={styles.servingsRow}>
              <Text style={[styles.rowLabel, { color: c.text }]}>Servings</Text>
              <View style={styles.stepper}>
                <Pressable style={[styles.stepBtn, { backgroundColor: c.chip }]} onPress={() => setServings(servings - 1)} accessibilityLabel="Fewer servings">
                  <Text style={[styles.stepText, { color: c.text }]}>−</Text>
                </Pressable>
                <Text style={[styles.stepValue, { color: c.text }]} accessibilityLabel={`${servings} servings`}>{fmt(servings, 1)}</Text>
                <Pressable style={[styles.stepBtn, { backgroundColor: c.chip }]} onPress={() => setServings(servings + 1)} accessibilityLabel="More servings">
                  <Text style={[styles.stepText, { color: c.text }]}>＋</Text>
                </Pressable>
              </View>
            </View>
            <View style={[styles.divider, { backgroundColor: c.border }]} />
            <Text style={[styles.rowLabel, { color: c.text }]}>Cooked weight (optional)</Text>
            <View style={styles.cookedRow}>
              <TextInput
                style={[input, { flex: 1, minWidth: 0 }]}
                value={cookedText}
                onChangeText={changeCooked}
                keyboardType="decimal-pad"
                placeholder={raw ? `${fmt(raw)} (raw total)` : 'e.g. 1450'}
                placeholderTextColor={c.faint}
                accessibilityLabel="Cooked weight in grams"
              />
              <Text style={[styles.gramUnit, { color: c.sub }]}>g</Text>
            </View>
            <Text style={[styles.hint, { color: c.sub }]}>
              Weigh the finished dish without the pot. Cooking changes weight (water boils off, rice soaks it up), so
              this makes portions you weigh out exact.{raw > 0 ? ` One serving ≈ ${fmt(gramsPerServing(draft))} g.` : ''}
            </Text>
            <PotWeigher
              isDark={isDark}
              onUse={(g) => {
                changeCooked(fmt(g));
                feedback.success();
              }}
            />
          </View>

          {draft.ingredients.length > 0 && (
            <Pressable style={[styles.secondaryBtn, { borderColor: c.border, backgroundColor: c.card }]} onPress={() => setShowBoxes(true)}>
              <Text style={[styles.secondaryText, { color: c.text }]}>
                🥡 {boxes ? `Meal-prep boxes (${boxes})` : 'Split into meal-prep boxes'}
              </Text>
            </Pressable>
          )}

          {!isNew && onDelete && (
            <Pressable
              style={styles.deleteBtn}
              onPress={() => feedback.confirm('Delete recipe', `Delete “${recipe.name}”? This can't be undone.`, () => onDelete(recipe.id))}>
              <Text style={[styles.deleteText, { color: c.danger }]}>Delete recipe</Text>
            </Pressable>
          )}
        </ScrollView>

        {picking && (
          <FoodPicker
            overlay
            isDark={isDark}
            title="Add ingredient"
            confirmLabel="Add to recipe"
            closeLabel="Done"
            recipes={subRecipes}
            onPick={(f) => {
              const sub = f.recipeId ? subRecipes.find((r) => r.id === f.recipeId) : undefined;
              addIngredient(sub ? recipeAsIngredient(sub, f.amount) : makeIngredient(f.name, f.per100, f.amount));
            }}
            onClose={() => setPicking(false)}
            onScan={() => {
              setPicking(false);
              onScanIngredient(draft);
            }}
          />
        )}

        <MealPrepCreator
          visible={showBoxes}
          recipe={draft}
          onSave={(mealpreps: MealPrep[]) => {
            setDraft((d) => ({ ...d, mealpreps: mealpreps.length ? mealpreps : undefined }));
            setShowBoxes(false);
          }}
          onCancel={() => setShowBoxes(false)}
        />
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
  headerSave: { fontWeight: '700', textAlign: 'right' },
  headerTitle: { fontSize: 17, fontWeight: '700' },
  body: { padding: 16, gap: 10 },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 11, fontSize: 16 },
  nameInput: { fontSize: 20, fontWeight: '700', paddingVertical: 14 },
  card: { borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, padding: 16 },
  cardLabel: { fontSize: 12, fontWeight: '700', letterSpacing: 0.6 },
  kcal: { fontSize: 34, fontWeight: '800', marginTop: 4 },
  macros: { flexDirection: 'row', gap: 8, marginTop: 12 },
  macro: { flex: 1, borderRadius: 10, paddingVertical: 8, alignItems: 'center' },
  macroVal: { fontSize: 15, fontWeight: '700' },
  macroLabel: { fontSize: 11, marginTop: 2 },
  summaryLine: { fontSize: 13, marginTop: 12 },
  section: { fontSize: 18, fontWeight: '800', marginTop: 14 },
  hint: { fontSize: 13, lineHeight: 19, marginTop: 6 },
  ingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  ingName: { fontSize: 15, fontWeight: '600' },
  ingSub: { fontSize: 12, marginTop: 2 },
  gramInput: { width: 78, textAlign: 'right', paddingVertical: 8, paddingHorizontal: 10, fontWeight: '700' },
  gramUnit: { fontSize: 15, fontWeight: '600' },
  remove: { fontSize: 18, fontWeight: '700', paddingHorizontal: 4 },
  addRow: { flexDirection: 'row', gap: 10, marginTop: 4 },
  addBtn: { flex: 2, borderRadius: 14, paddingVertical: 14, alignItems: 'center' },
  scanBtn: { flex: 1 },
  addBtnText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  servingsRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  rowLabel: { fontSize: 16, fontWeight: '600' },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  stepBtn: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  stepText: { fontSize: 22, fontWeight: '600' },
  stepValue: { fontSize: 20, fontWeight: '800', minWidth: 30, textAlign: 'center' },
  divider: { height: StyleSheet.hairlineWidth, marginVertical: 14 },
  cookedRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 },
  secondaryBtn: { borderRadius: 14, borderWidth: 1, paddingVertical: 14, alignItems: 'center', marginTop: 10 },
  secondaryText: { fontSize: 16, fontWeight: '600' },
  deleteBtn: { paddingVertical: 16, alignItems: 'center', marginTop: 8 },
  deleteText: { fontSize: 16, fontWeight: '600' },
});
