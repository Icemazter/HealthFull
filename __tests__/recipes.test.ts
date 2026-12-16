import {
  createNewRecipe,
  gramsPerServing,
  makeIngredient,
  normalizeRecipe,
  nutritionForGrams,
  nutritionForServings,
  nutritionPerServing,
  Recipe,
  recipeTotals,
  recipeYieldGrams,
  setIngredientGrams,
} from '@/utils/recipes';

const rice = { calories: 360, protein: 7, carbs: 79, fat: 0.6, fiber: 1.3 }; // dry, per 100 g
const chicken = { calories: 120, protein: 23, carbs: 0, fat: 2.5, fiber: 0 };

const build = (over: Partial<Recipe> = {}): Recipe => ({
  ...createNewRecipe('Chicken & rice'),
  ingredients: [makeIngredient('Rice', rice, 300), makeIngredient('Chicken', chicken, 600)],
  totalWeightInGrams: 900,
  ...over,
});

describe('ingredients', () => {
  it('scales nutrition with grams', () => {
    const ing = makeIngredient('Rice', rice, 300);
    expect(ing.calories).toBeCloseTo(1080);
    const more = setIngredientGrams(ing, 450);
    expect(more.calories).toBeCloseTo(1620);
    expect(more.protein).toBeCloseTo(31.5);
    expect(setIngredientGrams(more, 0).calories).toBe(0);
    // going through zero must not lose the per-100g values
    expect(setIngredientGrams(setIngredientGrams(more, 0), 100).calories).toBeCloseTo(360);
  });
});

describe('servings and cooked weight', () => {
  it('splits by servings', () => {
    const r = build({ servings: 4 });
    expect(recipeTotals(r).calories).toBeCloseTo(1800);
    expect(nutritionPerServing(r).calories).toBeCloseTo(450);
    expect(nutritionForServings(r, 1.5).protein).toBeCloseTo(((21 + 138) / 4) * 1.5);
  });

  it('uses cooked weight for weighed portions', () => {
    // 300 g dry rice soaks up water: dish weighs 1500 g cooked
    const r = build({ servings: 4, cookedWeightInGrams: 1500 });
    expect(recipeYieldGrams(r)).toBe(1500);
    expect(gramsPerServing(r)).toBe(375);
    expect(nutritionForGrams(r, 375).calories).toBeCloseTo(450);
    // without cooked weight the same 375 g plate would be badly overcounted
    expect(nutritionForGrams(build({ servings: 4 }), 375).calories).toBeCloseTo(750);
  });

  it('handles empty input safely', () => {
    expect(nutritionForGrams(build(), 0).calories).toBe(0);
    expect(nutritionPerServing({ ...build(), ingredients: [] }).calories).toBe(0);
  });
});

describe('normalizeRecipe (migration)', () => {
  it('repairs old Basics ingredients that stored per-100g values as totals', () => {
    const legacy: Recipe = {
      ...createNewRecipe('Old'),
      ingredients: [
        // old bug: 14 g olive oil stored as 884 kcal
        { id: 'a', name: 'Olive Oil', calories: 884, protein: 0, carbs: 0, fat: 100, fiber: 0, weightInGrams: 14 },
        // a correctly stored legacy item (no per100 yet)
        { id: 'b', name: 'Tomatoes', calories: 36, protein: 1.8, carbs: 7.8, fat: 0.4, fiber: 2.4, weightInGrams: 200 },
      ],
      totalWeightInGrams: 214,
    };
    const fixed = normalizeRecipe(legacy);
    const oil = fixed.ingredients.find((i) => i.id === 'a')!;
    expect(oil.calories).toBeCloseTo(123.76);
    expect(oil.fat).toBeCloseTo(14);
    const tom = fixed.ingredients.find((i) => i.id === 'b')!;
    expect(tom.calories).toBeCloseTo(36);
    expect(tom.per100!.calories).toBeCloseTo(18);
  });

  it('leaves current recipes untouched', () => {
    const r = build();
    expect(normalizeRecipe(r)).toBe(r);
  });
});
