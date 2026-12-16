/**
 * End-to-end check of recipes + food logging in the web app (phone viewport).
 * Needs the dev server: `npx expo start --web --port 8081`, then
 *   BARCODE_Y4M=/path/to/barcode.y4m node e2e/recipes.e2e.js
 * (make the video with `python3 e2e/make-barcode-video.py`).
 */
const { chromium, devices } = require('playwright');
const assert = require('assert');

const BASE = process.env.BASE_URL || 'http://localhost:8081';
const Y4M = process.env.BARCODE_Y4M;
const SHOTS = process.env.SHOTS_DIR;

const step = (msg) => console.log(`✔ ${msg}`);

(async () => {
  const args = ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'];
  if (Y4M) args.push(`--use-file-for-fake-video-capture=${Y4M}`);
  const browser = await chromium.launch({ args });
  const ctx = await browser.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 1, permissions: ['camera'] });
  const page = await ctx.newPage();
  const dialogs = [];
  page.on('dialog', (d) => {
    dialogs.push(d.message());
    d.accept();
  });
  await page.route('**/world.openfoodfacts.org/**', (route) =>
    route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        status: 1,
        product: {
          product_name: 'Krossade tomater',
          brands: 'ICA',
          serving_quantity: 400,
          categories_tags: ['en:canned-tomatoes'],
          nutriments: { 'energy-kcal_100g': 24, proteins_100g: 1.2, carbohydrates_100g: 3.6, fat_100g: 0.2, fiber_100g: 1.1 },
        },
      }),
    }),
  );
  const shot = async (name) => SHOTS && page.screenshot({ path: `${SHOTS}/${name}.png` });
  const storage = (key) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) || 'null'), key);

  // ---- 1. Legacy recipe with the old Basics bug gets repaired --------------
  await page.goto(BASE + '/', { waitUntil: 'networkidle' });
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('recipes', JSON.stringify([{
      id: 'legacy', name: 'Old salad', createdAt: 1, lastModified: 1, totalWeightInGrams: 114,
      ingredients: [
        { id: 'a', name: 'Olive Oil', calories: 884, protein: 0, carbs: 0, fat: 100, fiber: 0, weightInGrams: 14 },
        { id: 'b', name: 'Broccoli', calories: 34, protein: 2.8, carbs: 7, fat: 0.4, fiber: 2.4, weightInGrams: 100 },
      ],
    }]));
  });
  await page.reload({ waitUntil: 'networkidle' });
  await page.getByText('Old salad').waitFor();
  assert.ok(await page.getByText('158 kcal · 3 g protein per serving').isVisible(), 'legacy recipe repaired (124 + 34 kcal)');
  step('old recipe migrated: 14 g olive oil now 124 kcal, not 884');

  // ---- 2. Build a recipe ----------------------------------------------------
  await page.getByLabel('New recipe').click();
  await page.getByLabel('Recipe name').fill('Chicken & broccoli');
  await page.getByText('＋ Add ingredient').click();
  await page.getByLabel('Search ingredients').fill('chick');
  await page.getByLabel('Choose Chicken Breast').click();
  await page.getByLabel('Amount in g').fill('600');
  assert.ok(await page.getByText('990 kcal', { exact: true }).isVisible(), 'preview 600 g chicken = 990 kcal');
  await page.getByText('Add to recipe').click();
  await page.getByText('＋ Add ingredient').click();
  await page.getByLabel('Search ingredients').fill('broc');
  await page.getByLabel('Choose Broccoli').click();
  await page.getByText('Add to recipe').click();
  await page.getByText('＋ Add ingredient').click();
  await page.getByLabel('Search ingredients').fill('olive');
  await page.getByLabel('Choose Olive Oil').click();
  await page.getByText('14 g (typical)').click();
  await page.getByText('Add to recipe').click();
  step('added chicken 600 g, broccoli 100 g, olive oil 14 g via search');

  // edit grams inline and remove an ingredient
  await page.getByLabel('Grams of Broccoli').fill('300');
  await page.getByLabel('Remove Olive Oil').click();
  assert.ok(dialogs.pop().includes('Remove Olive Oil'), 'remove asks for confirmation');
  await page.getByLabel('More servings').click();
  await page.getByLabel('More servings').click();
  await page.getByLabel('More servings').click();
  // 990 + 102 = 1092 kcal / 4 servings = 273
  assert.ok(await page.getByText('273 kcal', { exact: true }).isVisible(), 'per serving after edit');
  await page.getByLabel('Cooked weight in grams').fill('800');
  await shot('recipe-editor');
  step('inline grams edit, remove (with confirm), 4 servings, cooked weight 800 g');

  // ---- 3. Scan an ingredient into the recipe ------------------------------
  if (Y4M) {
    await page.getByLabel('Scan an ingredient barcode').click();
    const add = page.getByText(/to Recipe/);
    await add.waitFor({ timeout: 30000 });
    await page.getByText('⚖️ Serving Size per Item').count(); // no-op: recipe mode shows total only
    await page.locator('input').first().fill('400');
    await page.getByText(/Add 400g to Recipe/).click();
    await page.getByText('Krossade tomater · ICA').waitFor({ timeout: 10000 });
    assert.ok(await page.getByLabel('Grams of Krossade tomater · ICA').inputValue() === '400');
    step('scanned tomatoes into the open recipe; draft kept, 400 g added');
  }

  // validation: empty name cannot be saved
  const name = await page.getByLabel('Recipe name').inputValue();
  await page.getByLabel('Recipe name').fill('');
  await page.getByLabel('Save recipe').click();
  assert.ok(dialogs.pop().includes('Name your recipe'), 'save blocked without name');
  await page.getByLabel('Recipe name').fill(name);
  await page.getByLabel('Save recipe').click();
  await page.getByText('Chicken & broccoli').waitFor();
  const saved = (await storage('recipes')).find((r) => r.name === 'Chicken & broccoli');
  assert.strictEqual(saved.servings, 4);
  assert.strictEqual(saved.cookedWeightInGrams, 800);
  step('saved; name validation works');

  // ---- 4. Log it ----------------------------------------------------------
  await page.getByLabel('Log Chicken & broccoli').click();
  await page.getByText('1½', { exact: true }).click();
  await shot('recipe-logger');
  const kcalTotal = Math.round(saved.ingredients.reduce((s, i) => s + i.calories, 0));
  const expected = Math.round((kcalTotal / 4) * 1.5);
  await page.getByText(new RegExp(`^Log 1.5 servings · ${expected} kcal$`)).click();
  let entries = await storage('food_entries');
  assert.strictEqual(entries.length, 1);
  assert.strictEqual(Math.round(entries[0].calories), expected);
  step(`logged 1½ servings = ${expected} kcal`);

  // weighed portion uses cooked weight
  await page.getByLabel('Log Chicken & broccoli').click();
  await page.getByText('Weighed (g)').click();
  await page.getByLabel('Grams').fill('200');
  await page.getByText(/^Log 200 g/).click();
  entries = await storage('food_entries');
  assert.strictEqual(Math.round(entries[0].calories), Math.round((kcalTotal * 200) / 800));
  step('logged a 200 g plate using the 800 g cooked weight');

  // ---- 5. "+ Add" sheet: search basics with amount, and quick add ----------
  await page.getByText('+ Add', { exact: true }).click();
  await page.getByLabel('Search ingredients').fill('banana');
  await page.getByLabel('Choose Banana').click();
  await page.getByLabel('Amount in g').fill('120');
  await page.getByText('Snack', { exact: true }).click();
  await page.getByText('Log it', { exact: true }).click();
  entries = await storage('food_entries');
  const banana = entries.find((e) => e.name.startsWith('Banana'));
  assert.strictEqual(banana.name, 'Banana (120 g)');
  assert.strictEqual(banana.calories, 107);
  assert.strictEqual(banana.mealType, 'Snack');
  step('“+ Add”: Banana 120 g = 107 kcal as Snack');

  await page.getByText('+ Add', { exact: true }).click();
  await page.getByText('✏️ Label / quick add').click();
  await page.getByText('Quick add totals').click();
  await page.getByLabel('Food name').fill('Restaurant lunch');
  await page.getByLabel('Calories (kcal)').fill('850');
  await page.getByLabel('Protein (g)').fill('40');
  await page.getByText('Log it', { exact: true }).click();
  entries = await storage('food_entries');
  const quick = entries.find((e) => e.name === 'Restaurant lunch');
  assert.strictEqual(quick.calories, 850);
  assert.strictEqual(quick.protein, 40);
  step('quick add logs totals as typed');

  await page.waitForTimeout(500);
  await shot('home-after');
  await browser.close();
  console.log('\nAll recipe/logging E2E checks passed.');
})().catch(async (e) => {
  console.error('✘', e.message);
  process.exit(1);
});
