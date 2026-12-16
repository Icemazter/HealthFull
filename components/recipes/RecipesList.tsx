import { nutritionPerServing, Recipe, recipeServings } from '@/utils/recipes';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { fmt, recipeColors } from './theme';

interface RecipeListProps {
  recipes: Recipe[];
  isDark?: boolean;
  onEditRecipe: (recipe: Recipe) => void;
  onLogRecipe: (recipe: Recipe) => void;
  onCreateNew: () => void;
}

/** Recipes on the nutrition screen: tap to log, "Edit" to change. */
export const RecipesList = React.memo(function RecipesList({ recipes, isDark = false, onEditRecipe, onLogRecipe, onCreateNew }: RecipeListProps) {
  const c = recipeColors(isDark);
  const sorted = [...recipes].sort((a, b) => (b.lastModified ?? 0) - (a.lastModified ?? 0));

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={[styles.title, { color: c.text }]}>🍳 Recipes</Text>
        <Pressable style={[styles.addButton, { backgroundColor: c.primary }]} onPress={onCreateNew} accessibilityRole="button" accessibilityLabel="New recipe">
          <Text style={styles.addButtonText}>＋ New</Text>
        </Pressable>
      </View>

      {sorted.length === 0 ? (
        <Pressable style={[styles.empty, { borderColor: c.border }]} onPress={onCreateNew}>
          <Text style={[styles.emptyText, { color: c.text }]}>Build a recipe once, log it in two taps</Text>
          <Text style={[styles.emptySub, { color: c.sub }]}>Great for meal prep and family dinners</Text>
        </Pressable>
      ) : (
        sorted.map((recipe) => {
          const per = nutritionPerServing(recipe);
          const servings = recipeServings(recipe);
          return (
            <Pressable
              key={recipe.id}
              style={({ pressed }) => [styles.card, { backgroundColor: pressed ? c.cardAlt : c.card, borderColor: c.border }]}
              onPress={() => onLogRecipe(recipe)}
              accessibilityRole="button"
              accessibilityLabel={`Log ${recipe.name}`}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.name, { color: c.text }]} numberOfLines={1}>{recipe.name}</Text>
                <Text style={[styles.info, { color: c.sub }]}>
                  {fmt(per.calories)} kcal · {fmt(per.protein)} g protein per serving
                </Text>
                <Text style={[styles.meta, { color: c.faint }]}>
                  {servings > 1 ? `${fmt(servings, 1)} servings · ` : ''}
                  {recipe.ingredients.length} ingredient{recipe.ingredients.length === 1 ? '' : 's'}
                  {recipe.mealpreps?.length ? ` · ${recipe.mealpreps.length} boxes` : ''}
                </Text>
              </View>
              <Pressable onPress={() => onEditRecipe(recipe)} hitSlop={10} style={[styles.editBtn, { backgroundColor: c.chip }]} accessibilityLabel={`Edit ${recipe.name}`}>
                <Text style={[styles.editText, { color: c.text }]}>Edit</Text>
              </Pressable>
              <View style={[styles.logPill, { backgroundColor: c.primary }]}>
                <Text style={styles.logText}>Log</Text>
              </View>
            </Pressable>
          );
        })
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  container: { marginHorizontal: 16, marginTop: 20, gap: 8 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 },
  title: { fontSize: 20, fontWeight: '800' },
  addButton: { paddingVertical: 8, paddingHorizontal: 14, borderRadius: 18 },
  addButtonText: { color: '#fff', fontSize: 14, fontWeight: '700' },
  empty: { borderWidth: 1.5, borderStyle: 'dashed', borderRadius: 14, padding: 18, alignItems: 'center', gap: 4 },
  emptyText: { fontSize: 15, fontWeight: '700' },
  emptySub: { fontSize: 13 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 14,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
  },
  name: { fontSize: 16, fontWeight: '700' },
  info: { fontSize: 13, marginTop: 3 },
  meta: { fontSize: 12, marginTop: 2 },
  editBtn: { paddingVertical: 7, paddingHorizontal: 12, borderRadius: 14 },
  editText: { fontSize: 13, fontWeight: '700' },
  logPill: { paddingVertical: 7, paddingHorizontal: 14, borderRadius: 14 },
  logText: { color: '#fff', fontSize: 13, fontWeight: '700' },
});
