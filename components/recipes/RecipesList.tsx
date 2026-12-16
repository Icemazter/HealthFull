import { nutritionPerServing, Recipe, recipeServings } from '@/utils/recipes';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { homeColors, radius, space, TOUCH } from '@/components/home/theme';
import { fmt } from './theme';

interface RecipeListProps {
  recipes: Recipe[];
  isDark?: boolean;
  onEditRecipe: (recipe: Recipe) => void;
  onLogRecipe: (recipe: Recipe) => void;
  onCreateNew: () => void;
}

/** Recipes on the nutrition screen: tap to log, "Edit" to change. */
export const RecipesList = React.memo(function RecipesList({ recipes, isDark = false, onEditRecipe, onLogRecipe, onCreateNew }: RecipeListProps) {
  const c = homeColors(isDark);
  const sorted = [...recipes].sort((a, b) => (b.lastModified ?? 0) - (a.lastModified ?? 0));

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={[styles.title, { color: c.text }]}>Recipes</Text>
        <Pressable
          style={({ pressed }) => [styles.addButton, { backgroundColor: c.tonal, opacity: pressed ? 0.8 : 1 }]}
          onPress={onCreateNew}
          accessibilityRole="button"
          accessibilityLabel="New recipe">
          <Text style={[styles.addButtonText, { color: c.tonalText }]}>＋ New</Text>
        </Pressable>
      </View>

      {sorted.length === 0 ? (
        <Pressable style={[styles.empty, { borderColor: c.border }]} onPress={onCreateNew}>
          <Text style={[styles.emptyText, { color: c.text }]}>Build a recipe once, log it in two taps</Text>
          <Text style={[styles.emptySub, { color: c.sub }]}>Great for meal prep and family dinners</Text>
        </Pressable>
      ) : (
        <View style={[styles.group, { backgroundColor: c.card, borderColor: c.border }]}>
          {sorted.map((recipe, i) => {
            const per = nutritionPerServing(recipe);
            const servings = recipeServings(recipe);
            return (
              <Pressable
                key={recipe.id}
                style={({ pressed }) => [
                  styles.row,
                  i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
                  pressed && { backgroundColor: c.quiet },
                ]}
                onPress={() => onLogRecipe(recipe)}
                accessibilityRole="button"
                accessibilityLabel={`Log ${recipe.name}`}>
                <View style={styles.rowText}>
                  <Text style={[styles.name, { color: c.text }]} numberOfLines={1}>{recipe.name}</Text>
                  <Text style={[styles.info, { color: c.sub }]}>
                    {fmt(per.calories)} kcal · {fmt(per.protein)} g protein per serving
                  </Text>
                  <Text style={[styles.meta, { color: c.sub }]}>
                    {servings > 1 ? `${fmt(servings, 1)} servings · ` : ''}
                    {recipe.ingredients.length} ingredient{recipe.ingredients.length === 1 ? '' : 's'}
                    {recipe.mealpreps?.length ? ` · ${recipe.mealpreps.length} boxes` : ''}
                  </Text>
                </View>
                <Pressable
                  onPress={() => onEditRecipe(recipe)}
                  style={({ pressed }) => [styles.editBtn, { backgroundColor: pressed ? c.border : c.quiet }]}
                  accessibilityRole="button"
                  accessibilityLabel={`Edit ${recipe.name}`}>
                  <Text style={[styles.editText, { color: c.text }]}>Edit</Text>
                </Pressable>
                <View style={[styles.logPill, { backgroundColor: c.accent }]}>
                  <Text style={[styles.logText, { color: c.onAccent }]}>Log</Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  container: { gap: space.md },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: 20, fontWeight: '700', letterSpacing: -0.3 },
  addButton: {
    minHeight: TOUCH,
    paddingHorizontal: space.lg,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addButtonText: { fontSize: 15, fontWeight: '700' },
  empty: { borderWidth: 1.5, borderStyle: 'dashed', borderRadius: radius.lg, padding: space.xl, alignItems: 'center', gap: space.xs },
  emptyText: { fontSize: 15, fontWeight: '700', textAlign: 'center' },
  emptySub: { fontSize: 13, textAlign: 'center' },
  group: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingVertical: space.md,
    paddingLeft: space.lg,
    paddingRight: space.md,
  },
  rowText: { flex: 1, minWidth: 0 },
  name: { fontSize: 16, fontWeight: '600' },
  info: { fontSize: 13, marginTop: 3 },
  meta: { fontSize: 12, marginTop: 2 },
  editBtn: {
    minHeight: TOUCH,
    minWidth: TOUCH,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  editText: { fontSize: 14, fontWeight: '600' },
  logPill: { paddingVertical: 7, paddingHorizontal: space.md, borderRadius: radius.pill },
  logText: { fontSize: 13, fontWeight: '700' },
});
