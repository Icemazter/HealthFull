/**
 * Recipe management utilities for meal prep composition
 * Allows users to create composite meals from multiple ingredients
 * and scale portions for meal prep containers
 */

import { BASIC_INGREDIENTS } from '@/constants/basic-ingredients';

export interface Nutrients {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
}

export const ZERO_NUTRIENTS: Nutrients = { calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 };

export interface RecipeIngredient {
  id: string;
  name: string;
  /** Totals for weightInGrams (kept for compatibility; derived from per100) */
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  weightInGrams: number; // weight of this ingredient in the recipe
  /** Nutrition per 100 g (source of truth when present) */
  per100?: Nutrients;
  /**
   * Set when the ingredient is another of your recipes, weighed cooked
   * (e.g. 200 g of a meat sauce). Its per100 follows that recipe.
   */
  recipeId?: string;
}

export interface MealPrepIngredient {
  ingredientId: string;
  name: string;
  weightInGrams: number;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
}

export interface MealPrep {
  id: string;
  boxNumber: number;
  label: string;
  ingredients: MealPrepIngredient[];
  totalWeightInGrams: number;
}

export interface Recipe {
  id: string;
  name: string;
  ingredients: RecipeIngredient[];
  totalWeightInGrams: number; // total weight of the complete recipe
  mealpreps?: MealPrep[];
  /** How many servings the recipe makes (default 1) */
  servings?: number;
  /**
   * Weight of the finished dish. Cooking changes weight (water evaporates,
   * rice/pasta absorb water), so portions weighed from the pot should use
   * this rather than the sum of raw ingredients.
   */
  cookedWeightInGrams?: number;
  createdAt: number;
  lastModified: number;
}

/**
 * Calculate total nutrition for all ingredients in a recipe
 */
export function calculateRecipeNutrition(ingredients: RecipeIngredient[]) {
  return ingredients.reduce(
    (totals, ingredient) => ({
      calories: totals.calories + ingredient.calories,
      protein: totals.protein + ingredient.protein,
      carbs: totals.carbs + ingredient.carbs,
      fat: totals.fat + ingredient.fat,
      fiber: totals.fiber + ingredient.fiber,
    }),
    { calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 }
  );
}

/**
 * Scale recipe nutrition by a portion size in grams
 * Example: recipe is 1000g, you want 300g portion
 * returns nutrition for 300g
 */
export function portionRecipe(
  recipe: Recipe,
  portionSizeInGrams: number
) {
  // Ensure we have valid numbers
  if (!portionSizeInGrams || portionSizeInGrams <= 0 || !recipe.totalWeightInGrams) {
    return { calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 };
  }

  const recipeTotalNutrition = calculateRecipeNutrition(recipe.ingredients);
  const scaleFactor = portionSizeInGrams / recipe.totalWeightInGrams;

  return {
    calories: recipeTotalNutrition.calories * scaleFactor,
    protein: recipeTotalNutrition.protein * scaleFactor,
    carbs: recipeTotalNutrition.carbs * scaleFactor,
    fat: recipeTotalNutrition.fat * scaleFactor,
    fiber: recipeTotalNutrition.fiber * scaleFactor,
  };
}

/**
 * Calculate nutrition per 100g of the recipe
 * Useful for displaying nutritional info like scanned products
 */
export function getNutritionPer100g(recipe: Recipe) {
  return portionRecipe(recipe, 100);
}

/**
 * Add ingredient to recipe and update total weight
 */
export function addIngredientToRecipe(
  recipe: Recipe,
  ingredient: RecipeIngredient
): Recipe {
  const updatedIngredients = [...recipe.ingredients, ingredient];
  const totalWeight = updatedIngredients.reduce(
    (sum, ing) => sum + ing.weightInGrams,
    0
  );

  return {
    ...recipe,
    ingredients: updatedIngredients,
    totalWeightInGrams: totalWeight,
    lastModified: Date.now(),
  };
}

/**
 * Remove ingredient from recipe
 */
export function removeIngredientFromRecipe(
  recipe: Recipe,
  ingredientId: string
): Recipe {
  const updatedIngredients = recipe.ingredients.filter(
    (ing) => ing.id !== ingredientId
  );
  const totalWeight = updatedIngredients.reduce(
    (sum, ing) => sum + ing.weightInGrams,
    0
  );

  return {
    ...recipe,
    ingredients: updatedIngredients,
    totalWeightInGrams: totalWeight,
    lastModified: Date.now(),
  };
}

/**
 * Update ingredient weight in recipe
 */
export function updateIngredientWeight(
  recipe: Recipe,
  ingredientId: string,
  newWeightInGrams: number
): Recipe {
  const updatedIngredients = recipe.ingredients.map((ing) =>
    ing.id === ingredientId
      ? { ...ing, weightInGrams: newWeightInGrams }
      : ing
  );
  const totalWeight = updatedIngredients.reduce(
    (sum, ing) => sum + ing.weightInGrams,
    0
  );

  return {
    ...recipe,
    ingredients: updatedIngredients,
    totalWeightInGrams: totalWeight,
    lastModified: Date.now(),
  };
}

/**
 * Create a new empty recipe
 */
export function createNewRecipe(name: string): Recipe {
  return {
    id: `recipe_${Date.now()}`,
    name,
    ingredients: [],
    totalWeightInGrams: 0,
    createdAt: Date.now(),
    lastModified: Date.now(),
  };
}
/**
 * Generate evenly divided mealpreps from a recipe.
 * Each box gets an equal share of each ingredient by default.
 */
export function generateMealPreps(recipe: Recipe, boxCount: number): MealPrep[] {
  if (boxCount <= 0 || recipe.ingredients.length === 0) return [];

  return Array.from({ length: boxCount }, (_, i) => {
    const ingredients: MealPrepIngredient[] = recipe.ingredients.map((ing) => {
      const dividedWeight = parseFloat((ing.weightInGrams / boxCount).toFixed(1));
      const ratio = ing.weightInGrams > 0 ? dividedWeight / ing.weightInGrams : 0;
      return {
        ingredientId: ing.id,
        name: ing.name,
        weightInGrams: dividedWeight,
        calories: parseFloat((ing.calories * ratio).toFixed(1)),
        protein: parseFloat((ing.protein * ratio).toFixed(1)),
        carbs: parseFloat((ing.carbs * ratio).toFixed(1)),
        fat: parseFloat((ing.fat * ratio).toFixed(1)),
        fiber: parseFloat((ing.fiber * ratio).toFixed(1)),
      };
    });

    const totalWeight = ingredients.reduce((sum, ing) => sum + ing.weightInGrams, 0);

    return {
      id: `mealprep_${Date.now()}_${i}`,
      boxNumber: i + 1,
      label: `Box ${i + 1}`,
      ingredients,
      totalWeightInGrams: parseFloat(totalWeight.toFixed(1)),
    };
  });
}

/**
 * Calculate total nutrition for a single mealprep box
 */
export function calculateMealPrepNutrition(mealprep: MealPrep) {
  return mealprep.ingredients.reduce(
    (totals, ing) => ({
      calories: totals.calories + ing.calories,
      protein: totals.protein + ing.protein,
      carbs: totals.carbs + ing.carbs,
      fat: totals.fat + ing.fat,
      fiber: totals.fiber + ing.fiber,
    }),
    { calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 }
  );
}

/**
 * Recalculate a mealprep ingredient's nutrition after weight adjustment
 */
export function adjustMealPrepIngredientWeight(
  mealprep: MealPrep,
  ingredientId: string,
  newWeight: number,
  originalRecipeIngredient: RecipeIngredient
): MealPrep {
  const updatedIngredients = mealprep.ingredients.map((ing) => {
    if (ing.ingredientId !== ingredientId) return ing;
    
    // Calculate ratio from the original recipe ingredient's per-unit nutrition
    const originalRatio = originalRecipeIngredient.weightInGrams > 0
      ? newWeight / originalRecipeIngredient.weightInGrams
      : 0;

    return {
      ...ing,
      weightInGrams: parseFloat(newWeight.toFixed(1)),
      calories: parseFloat((originalRecipeIngredient.calories * originalRatio).toFixed(1)),
      protein: parseFloat((originalRecipeIngredient.protein * originalRatio).toFixed(1)),
      carbs: parseFloat((originalRecipeIngredient.carbs * originalRatio).toFixed(1)),
      fat: parseFloat((originalRecipeIngredient.fat * originalRatio).toFixed(1)),
      fiber: parseFloat((originalRecipeIngredient.fiber * originalRatio).toFixed(1)),
    };
  });

  const totalWeight = updatedIngredients.reduce((sum, ing) => sum + ing.weightInGrams, 0);

  return {
    ...mealprep,
    ingredients: updatedIngredients,
    totalWeightInGrams: parseFloat(totalWeight.toFixed(1)),
  };
}

// ---------------------------------------------------------------------------
// Per-100g model helpers
// ---------------------------------------------------------------------------

const round1 = (n: number) => Math.round(n * 10) / 10;

export const scaleNutrients = (n: Nutrients, factor: number): Nutrients => ({
  calories: n.calories * factor,
  protein: n.protein * factor,
  carbs: n.carbs * factor,
  fat: n.fat * factor,
  fiber: n.fiber * factor,
});

export const addNutrients = (a: Nutrients, b: Nutrients): Nutrients => ({
  calories: a.calories + b.calories,
  protein: a.protein + b.protein,
  carbs: a.carbs + b.carbs,
  fat: a.fat + b.fat,
  fiber: a.fiber + b.fiber,
});

const pickNutrients = (x: Partial<Nutrients>): Nutrients => ({
  calories: Number(x.calories) || 0,
  protein: Number(x.protein) || 0,
  carbs: Number(x.carbs) || 0,
  fat: Number(x.fat) || 0,
  fiber: Number(x.fiber) || 0,
});

/** Nutrition per 100 g for an ingredient (derived for legacy data). */
export function ingredientPer100(ing: RecipeIngredient): Nutrients {
  if (ing.per100) return pickNutrients(ing.per100);
  const w = Number(ing.weightInGrams) || 0;
  return w > 0 ? scaleNutrients(pickNutrients(ing), 100 / w) : { ...ZERO_NUTRIENTS };
}

let idCounter = 0;
export const newId = (prefix: string) => `${prefix}_${Date.now()}_${(idCounter++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export function makeIngredient(name: string, per100: Nutrients, grams: number): RecipeIngredient {
  const p = pickNutrients(per100);
  const totals = scaleNutrients(p, grams / 100);
  return { id: newId('ing'), name: name.trim() || 'Ingredient', ...totals, weightInGrams: grams, per100: p };
}

/** Change an ingredient's amount; nutrition follows from per-100g values. */
export function setIngredientGrams(ing: RecipeIngredient, grams: number): RecipeIngredient {
  const per100 = ingredientPer100(ing);
  const g = Math.max(0, Number(grams) || 0);
  return { ...ing, ...scaleNutrients(per100, g / 100), weightInGrams: g, per100 };
}

export const rawWeight = (recipe: Recipe) => recipe.ingredients.reduce((s, i) => s + (Number(i.weightInGrams) || 0), 0);

/** Weight of the finished dish: cooked weight if entered, else raw total. */
export const recipeYieldGrams = (recipe: Recipe) =>
  recipe.cookedWeightInGrams && recipe.cookedWeightInGrams > 0 ? recipe.cookedWeightInGrams : rawWeight(recipe);

export const recipeServings = (recipe: Recipe) => (recipe.servings && recipe.servings > 0 ? recipe.servings : 1);

export const recipeTotals = (recipe: Recipe): Nutrients =>
  recipe.ingredients.reduce((sum, i) => addNutrients(sum, pickNutrients(i)), { ...ZERO_NUTRIENTS });

export const nutritionPerServing = (recipe: Recipe): Nutrients =>
  scaleNutrients(recipeTotals(recipe), 1 / recipeServings(recipe));

/** Nutrition for a weighed portion of the finished dish. */
export function nutritionForGrams(recipe: Recipe, grams: number): Nutrients {
  const y = recipeYieldGrams(recipe);
  if (!(y > 0) || !(grams > 0)) return { ...ZERO_NUTRIENTS };
  return scaleNutrients(recipeTotals(recipe), grams / y);
}

export const nutritionForServings = (recipe: Recipe, servings: number): Nutrients =>
  scaleNutrients(recipeTotals(recipe), (Number(servings) || 0) / recipeServings(recipe));

export const nutritionPer100Cooked = (recipe: Recipe): Nutrients => nutritionForGrams(recipe, 100);

export const gramsPerServing = (recipe: Recipe) => recipeYieldGrams(recipe) / recipeServings(recipe);

export const roundNutrients = (n: Nutrients): Nutrients => ({
  calories: Math.round(n.calories),
  protein: round1(n.protein),
  carbs: round1(n.carbs),
  fat: round1(n.fat),
  fiber: round1(n.fiber),
});

const near = (a: number, b: number) => Math.abs(a - b) < 0.05;

/**
 * Bring a stored recipe up to the current model:
 * - every ingredient gets per100 values
 * - repairs ingredients added from the old "Basics" list, which stored the
 *   per-100g values as if they were the totals for the default weight
 *   (e.g. 14 g olive oil counted as 884 kcal)
 * - totalWeightInGrams is the raw sum
 */
export function normalizeRecipe(recipe: Recipe): Recipe {
  let changed = false;
  const ingredients = (recipe.ingredients ?? []).map((ing) => {
    if (ing.per100) return ing;
    changed = true;
    const basic = BASIC_INGREDIENTS.find((b) => b.name === ing.name);
    if (
      basic &&
      Number(ing.weightInGrams) !== 100 &&
      near(ing.calories, basic.calories) &&
      near(ing.protein, basic.protein) &&
      near(ing.fat, basic.fat)
    ) {
      return { ...makeIngredient(basic.name, basic, Number(ing.weightInGrams) || basic.defaultWeight), id: ing.id };
    }
    return setIngredientGrams(ing, Number(ing.weightInGrams) || 0);
  });
  const next = { ...recipe, ingredients };
  const total = rawWeight(next);
  if (!changed && near(total, recipe.totalWeightInGrams)) return recipe;
  return { ...next, totalWeightInGrams: total };
}

// ------------------------------------------------- recipes inside recipes ---

/** Does `recipe` use `targetId`, directly or through other recipes? */
export function recipeUses(list: Recipe[], recipe: Recipe, targetId: string, seen = new Set<string>()): boolean {
  for (const ing of recipe.ingredients) {
    if (!ing.recipeId) continue;
    if (ing.recipeId === targetId) return true;
    if (seen.has(ing.recipeId)) continue;
    seen.add(ing.recipeId);
    const sub = list.find((r) => r.id === ing.recipeId);
    if (sub && recipeUses(list, sub, targetId, seen)) return true;
  }
  return false;
}

/** Recipes that can go into recipe `recipeId` as an ingredient: not itself, nothing that uses it. */
export const usableAsIngredient = (list: Recipe[], recipeId: string) =>
  list.filter((r) => r.id !== recipeId && r.ingredients.length > 0 && !recipeUses(list, r, recipeId));

/** `grams` of a finished recipe (e.g. 200 g of meat sauce) as an ingredient. */
export function recipeAsIngredient(sub: Recipe, grams: number): RecipeIngredient {
  return { ...makeIngredient(sub.name, nutritionPer100Cooked(sub), grams), recipeId: sub.id };
}

const sameNutrients = (a: Nutrients, b?: Nutrients) =>
  !!b && (Object.keys(ZERO_NUTRIENTS) as (keyof Nutrients)[]).every((k) => Math.abs(a[k] - b[k]) < 0.001);

/**
 * Keep recipes that use other recipes in step with them: after a sauce gets a
 * new cooked weight or ingredients, every box made with it updates too.
 */
export function refreshLinkedRecipes(list: Recipe[]): Recipe[] {
  let next = list;
  for (let pass = 0; pass < 5; pass++) {
    let changed = false;
    const current = next;
    next = current.map((r) => {
      let touched = false;
      const ingredients = r.ingredients.map((ing) => {
        if (!ing.recipeId) return ing;
        const sub = current.find((x) => x.id === ing.recipeId);
        if (!sub || sub.ingredients.length === 0) return ing;
        const per100 = nutritionPer100Cooked(sub);
        if (sameNutrients(per100, ing.per100) && ing.name === sub.name) return ing;
        touched = true;
        return { ...setIngredientGrams({ ...ing, per100 }, ing.weightInGrams), name: sub.name };
      });
      if (!touched) return r;
      changed = true;
      const mealpreps = r.mealpreps?.map((mp) => ({
        ...mp,
        ingredients: mp.ingredients.map((mi) => {
          const ing = ingredients.find((i) => i.id === mi.ingredientId);
          return ing?.recipeId ? { ...mi, name: ing.name, ...scaleNutrients(ingredientPer100(ing), mi.weightInGrams / 100) } : mi;
        }),
      }));
      return { ...r, ingredients, ...(mealpreps ? { mealpreps } : {}) };
    });
    if (!changed) break;
  }
  return next;
}
