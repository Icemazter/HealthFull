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
  recipeAsIngredient,
  recipeUses,
  refreshLinkedRecipes,
  usableAsIngredient,
} from '@/utils/recipes';
import { rememberPot } from '@/components/recipes/PotWeigher';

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

describe('recipes inside recipes (lunchboxes)', () => {
  const base = (id: string, name: string, ingredients: Recipe['ingredients'], cooked?: number): Recipe => ({
    id, name, ingredients, totalWeightInGrams: 0, cookedWeightInGrams: cooked, createdAt: 0, lastModified: 0,
  });
  // 1000 g raw mince + 400 g tomato = 2,500 + 80 = 2,580 kcal, cooked down to 1000 g
  const sauce = base('sauce', 'Meat sauce', [
    makeIngredient('Mince', { calories: 250, protein: 20, carbs: 0, fat: 19, fiber: 0 }, 1000),
    makeIngredient('Tomato', { calories: 20, protein: 1, carbs: 4, fat: 0, fiber: 1 }, 400),
  ], 1000);
  const pasta = { calories: 359, protein: 13, carbs: 71, fat: 1.5, fiber: 3 };

  it('counts grams of a recipe by its cooked weight', () => {
    const ing = recipeAsIngredient(sauce, 200);
    expect(ing.recipeId).toBe('sauce');
    expect(ing.calories).toBeCloseTo(516); // 20 % of 2,580
    expect(ing.protein).toBeCloseTo(40.8);
  });

  it('a lunchbox of 200 g sauce + 60 g dry pasta logs as one serving', () => {
    const box = base('box', 'Pasta box', [recipeAsIngredient(sauce, 200), makeIngredient('Pasta (dry)', pasta, 60)]);
    expect(nutritionPerServing(box).calories).toBeCloseTo(516 + 215.4);
  });

  it('boxes follow the sauce when its cooked weight changes', () => {
    const box = base('box', 'Pasta box', [recipeAsIngredient(sauce, 200), makeIngredient('Pasta (dry)', pasta, 60)]);
    const thicker = { ...sauce, cookedWeightInGrams: 860 };
    const [, updated] = refreshLinkedRecipes([thicker, box]);
    expect(updated.ingredients[0].calories).toBeCloseTo((2580 * 200) / 860);
    expect(updated.ingredients[0].weightInGrams).toBe(200);
    expect(updated.ingredients[1]).toBe(box.ingredients[1]);
    // nothing changed: same objects back
    const again = refreshLinkedRecipes([thicker, updated]);
    expect(again[1]).toBe(updated);
  });

  it('never offers a recipe that would contain itself', () => {
    const box = base('box', 'Pasta box', [recipeAsIngredient(sauce, 200)]);
    const list = [sauce, box];
    expect(usableAsIngredient(list, 'box').map((r) => r.id)).toEqual(['sauce']);
    expect(usableAsIngredient(list, 'sauce')).toEqual([]); // the box uses the sauce
    expect(recipeUses(list, box, 'sauce')).toBe(true);
  });
});

describe('pots', () => {
  it('remembers empty pot weights, newest first, by weight', () => {
    let pots = rememberPot([], 1200, 'Big pot', 1);
    pots = rememberPot(pots, 800, '', 2);
    expect(pots.map((p) => [p.name, p.grams])).toEqual([['Pot 2', 800], ['Big pot', 1200]]);
    pots = rememberPot(pots, 1200, '', 3);
    expect(pots.map((p) => p.name)).toEqual(['Big pot', 'Pot 2']);
    expect(pots).toHaveLength(2);
  });
});
