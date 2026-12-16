/**
 * E2E: lunchboxes made from a recipe. A meat sauce gets its cooked weight
 * from the pot helper, a "Pasta box" uses 200 g of that sauce + 60 g dry
 * pasta, logs in one tap, and follows the sauce when it changes.
 * Needs the dev server: BASE_URL=http://localhost:8081 node e2e/lunchbox.e2e.js
 */
const { chromium, devices } = require('playwright');
const assert = require('assert');

const BASE = process.env.BASE_URL || 'http://localhost:8081';
const SHOTS = process.env.SHOTS_DIR;
const step = (msg) => console.log(`✔ ${msg}`);

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...devices['iPhone 13'], deviceScaleFactor: SHOTS ? 2 : 1 });
  const page = await ctx.newPage();
  page.on('dialog', (d) => d.accept());
  const storage = (key) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) || 'null'), key);
  const shot = async (name) => SHOTS && page.screenshot({ path: `${SHOTS}/${name}.png` });

  // A meat sauce: 1000 g mince (250 kcal/100 g) + 400 g tomato (20 kcal/100 g) = 2,580 kcal raw 1,400 g
  const per = (calories, protein, carbs, fat, fiber) => ({ calories, protein, carbs, fat, fiber });
  const ing = (id, name, p, g) => ({ id, name, ...Object.fromEntries(Object.entries(p).map(([k, v]) => [k, (v * g) / 100])), weightInGrams: g, per100: p });
  await page.goto(BASE + '/', { waitUntil: 'networkidle' });
  await page.evaluate((sauce) => {
    localStorage.clear();
    localStorage.setItem('recipes', JSON.stringify([sauce]));
  }, {
    id: 'sauce', name: 'Meat sauce', createdAt: 1, lastModified: 1, totalWeightInGrams: 1400, servings: 1,
    ingredients: [ing('m', 'Mince', per(250, 20, 0, 19, 0), 1000), ing('t', 'Tomato', per(20, 1, 4, 0, 1), 400)],
  });
  await page.reload({ waitUntil: 'networkidle' });

  // ---- 1. Cooked weight from the pot ---------------------------------------
  await page.getByLabel('Edit Meat sauce').click();
  await page.getByText('🍲 Weigh it in the pot').click();
  await page.getByLabel('Pot with food in grams').fill('2200');
  await page.getByLabel('Empty pot in grams').fill('1200');
  await page.getByLabel('Pot name').fill('Big pot');
  await shot('pot-weigher');
  await page.getByText('Use 1000 g of food').click();
  assert.strictEqual(await page.getByLabel('Cooked weight in grams').inputValue(), '1000');
  await page.getByLabel('Save recipe').click();
  await page.getByText('Meat sauce').first().waitFor();
  assert.strictEqual((await storage('recipes'))[0].cookedWeightInGrams, 1000);
  const pots = await storage('cooking_pots');
  assert.deepStrictEqual(pots.map((p) => [p.name, p.grams]), [['Big pot', 1200]]);
  step('pot helper: 2,200 g − 1,200 g pot = 1,000 g cooked; pot remembered');

  // ---- 2. A lunchbox recipe made of the sauce + dry pasta -------------------
  await page.getByLabel('New recipe').click();
  await page.getByLabel('Recipe name').fill('Pasta box');
  await page.getByText('＋ Add ingredient').click();
  await page.getByText('YOUR RECIPES').waitFor();
  await page.getByLabel('Search ingredients').fill('sauce');
  await page.getByLabel('Choose Meat sauce').click();
  await page.getByText(/Weigh the finished dish, e.g. the sauce/).waitFor();
  await page.getByLabel('Amount in g').fill('200');
  assert.ok(await page.getByText('516 kcal', { exact: true }).isVisible(), '200 g of 1,000 g cooked = 20 % of 2,580');
  await page.getByText('Add to recipe').click();
  await page.getByText('＋ Add ingredient').click();
  await page.getByLabel('Search ingredients').fill('pasta dry');
  await page.getByLabel('Choose Pasta (dry)').click();
  await page.getByLabel('Amount in g').fill('60');
  await page.getByText('Add to recipe').click();
  assert.ok(await page.getByText(/🍲 Your recipe, cooked · 516 kcal/).isVisible());
  // 516 + 215.4 = 731
  assert.ok(await page.getByText('731 kcal', { exact: true }).isVisible(), 'box per serving');
  await shot('lunchbox-editor');
  await page.getByLabel('Save recipe').click();
  await page.getByText('Pasta box').first().waitFor();
  step('Pasta box = 200 g Meat sauce (cooked) + 60 g dry pasta = 731 kcal');

  // the sauce can't use the box (it would contain itself)
  await page.getByLabel('Edit Meat sauce').click();
  await page.getByText('＋ Add ingredient').click();
  await page.getByLabel('Search ingredients').fill('box');
  await page.getByText(/No match for/).waitFor();
  await page.getByText('Done').click();
  await page.getByText('Cancel').click();
  step('a recipe is never offered inside itself');

  // ---- 3. Log a box in one tap ---------------------------------------------
  await page.getByLabel('Log Pasta box').click();
  await page.getByText(/^Log 1 serving · 731 kcal$/).click();
  let entries = await storage('food_entries');
  assert.strictEqual(entries.length, 1);
  assert.strictEqual(Math.round(entries[0].calories), 731);
  step('logged one box: 731 kcal');

  // ---- 4. New batch, thicker sauce: the box follows -------------------------
  await page.getByLabel('Edit Meat sauce').click();
  await page.getByText('🍲 Weigh it in the pot').click();
  assert.strictEqual(await page.getByLabel('Empty pot in grams').inputValue(), '1200', 'remembered pot prefilled');
  await page.getByLabel('Pot with food in grams').fill('2060');
  await page.getByText('Use 860 g of food').click();
  await page.getByLabel('Save recipe').click();
  await page.getByText('Meat sauce').first().waitFor();
  const box = (await storage('recipes')).find((r) => r.name === 'Pasta box');
  const sauceKcal = box.ingredients.find((i) => i.recipeId === 'sauce').calories;
  assert.strictEqual(Math.round(sauceKcal), Math.round((2580 * 200) / 860)); // 600
  await page.getByLabel('Log Pasta box').click();
  await page.getByText(/^Log 1 serving · 815 kcal$/).waitFor();
  step('sauce re-weighed at 860 g: the box updates to 600 + 215 = 815 kcal');

  await browser.close();
  console.log('All lunchbox E2E checks passed.');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
