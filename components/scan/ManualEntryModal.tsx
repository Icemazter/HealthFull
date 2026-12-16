import { FoodPicker } from '@/components/food/FoodPicker';
import { recipeColors } from '@/components/recipes/theme';
import { useAppTheme } from '@/hooks/use-theme';
import { defaultMealForNow, MEAL_TYPES, MealType } from '@/utils/meals';
import { Nutrients, roundNutrients, scaleNutrients } from '@/utils/recipes';
import React, { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

interface ManualEntryModalProps {
  visible: boolean;
  onAdd: (entry: {
    name: string;
    calories: number;
    protein: number;
    carbs: number;
    fat: number;
    fiber: number;
    mealType: MealType;
    /** Per-100g values and amount (absent for quick add) */
    per100?: Nutrients;
    amount?: number;
    unit?: 'g' | 'ml';
  }) => void;
  onCancel: () => void;
  /** Adding a recipe ingredient: no meal picker, no quick add */
  forRecipe?: boolean;
  title?: string;
}

const fmtAmount = (n: number) => String(Math.round(n * 10) / 10);

/** "Add food" sheet: search your foods/basics, enter a label, or quick add totals. */
export const ManualEntryModal = React.memo(function ManualEntryModal({ visible, onAdd, onCancel, forRecipe = false, title }: ManualEntryModalProps) {
  const { isDark } = useAppTheme();
  const c = recipeColors(isDark);
  const insets = useSafeAreaInsets();
  const [meal, setMeal] = useState<MealType>(defaultMealForNow());

  useEffect(() => {
    if (visible) setMeal(defaultMealForNow());
  }, [visible]);

  const mealPicker = (
    <View style={styles.mealWrap}>
      <Text style={[styles.mealLabel, { color: c.text }]}>Meal</Text>
      <View style={styles.chips}>
        {MEAL_TYPES.map((m) => (
          <Pressable
            key={m}
            onPress={() => setMeal(m)}
            style={[styles.chip, { backgroundColor: meal === m ? c.chipActive : c.chip }]}
            accessibilityState={{ selected: meal === m }}>
            <Text style={[styles.chipText, { color: meal === m ? '#fff' : c.text }]}>{m}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onCancel}>
      <View style={[styles.container, { backgroundColor: c.bg, paddingTop: insets.top, paddingBottom: insets.bottom }]}>
        {visible && (
        <FoodPicker
          isDark={isDark}
          title={title ?? (forRecipe ? 'Add ingredient' : 'Add food')}
          confirmLabel={forRecipe ? 'Add to recipe' : 'Log it'}
          closeLabel="Cancel"
          allowQuickAdd={!forRecipe}
          extra={forRecipe ? null : mealPicker}
          onClose={onCancel}
          onPick={(f) => {
            const totals = roundNutrients(scaleNutrients(f.per100, f.amount / 100));
            onAdd({
              name: f.quick ? f.name : `${f.name} (${fmtAmount(f.amount)} ${f.unit})`,
              ...totals,
              mealType: meal,
              ...(f.quick ? {} : { per100: f.per100, amount: f.amount, unit: f.unit }),
            });
          }}
        />
        )}
      </View>
    </Modal>
  );
});

const styles = StyleSheet.create({
  container: { flex: 1 },
  mealWrap: { marginTop: 18 },
  mealLabel: { fontSize: 15, fontWeight: '700', marginBottom: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingVertical: 9, paddingHorizontal: 16, borderRadius: 20 },
  chipText: { fontSize: 15, fontWeight: '600' },
});
