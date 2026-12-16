/**
 * End-to-end check of swipe-right-to-delete on the home screen's recipe rows,
 * with Undo. Phone viewport with touch (iPhone 13).
 * Needs the dev server: `npx expo start --web --port 8081`, then
 *   node e2e/recipe-swipe.e2e.js
 * Set SHOTS_DIR to save mid-swipe screenshots (light and dark).
 */
const { chromium, devices } = require('playwright');
const assert = require('assert');

const BASE = process.env.BASE_URL || 'http://localhost:8081';
const SHOTS = process.env.SHOTS_DIR;
const step = (msg) => console.log(`✔ ${msg}`);

const recipe = (id, name, lastModified, kcal) => ({
  id,
  name,
  createdAt: 1,
  lastModified,
  servings: 2,
  ingredients: [{ id: `${id}-i`, name: 'Rice', calories: kcal, protein: 10, carbs: 50, fat: 2, fiber: 1, weightInGrams: 200 }],
});
// Shown newest first: Chili, Pasta bake, Overnight oats, Lentil soup
const SEED = [
  recipe('oats', 'Overnight oats', 2000, 420),
  recipe('chili', 'Chili', 4000, 900),
  recipe('soup', 'Lentil soup', 1000, 600),
  recipe('pasta', 'Pasta bake', 3000, 1100),
];

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...devices['iPhone 13'], deviceScaleFactor: SHOTS ? 2 : 1 });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  const errors = [];
  page.on('pageerror', (e) => {
    // A third-party worker pulls a script from a CDN; not this feature's concern offline
    if (!/importScripts/.test(e.message)) errors.push(e.message);
  });

  const storage = (key) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) || 'null'), key);
  const storedNames = async () => (await storage('recipes')).map((r) => r.name);
  const row = (name) => page.getByLabel(`Log ${name}`, { exact: true });
  /** Recipe names in the order the list shows them. */
  const shownNames = () =>
    page.$$eval('[aria-label^="Log "][role="button"]', (els) =>
      els.map((e) => e.getAttribute('aria-label').slice(4)).filter((n) => !n.includes(' servings')),
    );
  const snackbar = page.getByText(/^Deleted “/);
  const loggerOpen = () => page.getByLabel('Servings').isVisible();

  const seed = async (extra = {}) => {
    await page.goto(BASE + '/', { waitUntil: 'networkidle' });
    await page.evaluate(
      ({ recipes, extra }) => {
        localStorage.clear();
        localStorage.setItem('recipes', JSON.stringify(recipes));
        for (const [k, v] of Object.entries(extra)) localStorage.setItem(k, JSON.stringify(v));
      },
      { recipes: SEED, extra },
    );
    await page.reload({ waitUntil: 'networkidle' });
    await row('Chili').waitFor();
    await row('Lentil soup').scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
  };

  /** Where a row is now (its left edge moves with the finger). */
  const box = async (name) => row(name).boundingBox();

  // Drag with the mouse: down, glide right in steps, (optionally hold), up.
  const mouseDrag = async (name, fraction, { steps = 12, release = true, stepDelay = 16 } = {}) => {
    const b = await box(name);
    const y = b.y + b.height / 2;
    const x0 = b.x + 40;
    await page.mouse.move(x0, y);
    await page.mouse.down();
    for (let i = 1; i <= steps; i++) {
      await page.mouse.move(x0 + (b.width * fraction * i) / steps, y);
      await page.waitForTimeout(stepDelay);
    }
    if (release) await page.mouse.up();
    return b;
  };

  // Drag with a finger: real touch events through the browser's input pipeline.
  const touch = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points });
  const touchDrag = async (name, dx, dy = 0, { steps = 12, stepDelay = 16 } = {}) => {
    const b = await box(name);
    const x0 = b.x + 40;
    const y0 = b.y + b.height / 2;
    await touch('touchStart', [{ x: x0, y: y0 }]);
    for (let i = 1; i <= steps; i++) {
      await touch('touchMove', [{ x: x0 + (dx * i) / steps, y: y0 + (dy * i) / steps }]);
      await page.waitForTimeout(stepDelay);
    }
    await touch('touchEnd', []);
    return b;
  };

  // ---- 1. Short drag springs back, keeps the recipe, doesn't open the logger --
  await seed();
  assert.deepStrictEqual(await shownNames(), ['Chili', 'Pasta bake', 'Overnight oats', 'Lentil soup']);
  const before = await box('Pasta bake');
  const half = await mouseDrag('Pasta bake', 0.25, { release: false });
  const mid = await box('Pasta bake');
  assert.ok(mid.x - half.x > half.width * 0.15, `row follows the pointer (moved ${Math.round(mid.x - half.x)} px)`);
  assert.ok(await page.getByText('Delete', { exact: true }).first().isVisible(), 'red Delete area revealed behind the row');
  await page.mouse.up();
  await page.waitForTimeout(700);
  assert.ok(Math.abs((await box('Pasta bake')).x - before.x) < 1, 'row sprang back');
  assert.ok(!(await loggerOpen()), 'letting go of a drag is not a tap (logger stays closed)');
  assert.ok(!(await snackbar.isVisible()), 'no undo snackbar');
  assert.deepStrictEqual(await storedNames(), SEED.map((r) => r.name), 'nothing deleted');
  step('short drag (25%) follows the pointer, then springs back; recipe kept');

  // A plain tap still logs, and Edit still edits
  await row('Pasta bake').click();
  await page.getByLabel('Servings').waitFor();
  await page.getByText('Cancel', { exact: true }).last().click();
  await page.waitForTimeout(300);
  await page.getByLabel('Edit Pasta bake').click();
  await page.getByLabel('Recipe name').waitFor();
  assert.strictEqual(await page.getByLabel('Recipe name').inputValue(), 'Pasta bake');
  await page.getByLabel('Close recipe').click();
  await page.waitForTimeout(400);
  step('tap still opens the logger; Edit still opens the editor');

  // ---- 2. Long drag right deletes and offers Undo ----------------------------
  await mouseDrag('Pasta bake', 0.6);
  await snackbar.waitFor({ timeout: 3000 });
  assert.strictEqual(await snackbar.textContent(), 'Deleted “Pasta bake”');
  await row('Pasta bake').waitFor({ state: 'detached' });
  assert.deepStrictEqual(await shownNames(), ['Chili', 'Overnight oats', 'Lentil soup']);
  assert.deepStrictEqual(await storedNames(), ['Overnight oats', 'Chili', 'Lentil soup'], 'removed from storage right away');
  assert.ok(!(await loggerOpen()), 'swipe did not open the logger');
  step('long drag (60%) deletes “Pasta bake” and shows “Deleted … Undo”');

  // ---- 3. Undo restores it in the same spot ---------------------------------
  await page.getByRole('button', { name: 'Undo' }).click();
  await row('Pasta bake').waitFor();
  assert.ok(!(await snackbar.isVisible()), 'snackbar closes on Undo');
  assert.deepStrictEqual(await shownNames(), ['Chili', 'Pasta bake', 'Overnight oats', 'Lentil soup']);
  assert.deepStrictEqual(await storedNames(), SEED.map((r) => r.name), 'same place in storage too');
  const restored = (await storage('recipes')).find((r) => r.id === 'pasta');
  assert.strictEqual(restored.lastModified, 3000, 'restored unchanged');
  step('Undo puts it back in the same position (list and storage)');

  // ---- 4. Touch: vertical drag scrolls the page; horizontal swipe deletes ---
  await page.waitForTimeout(500);
  const scroller = () =>
    page.evaluate(() => {
      const el = [...document.querySelectorAll('div')].find((d) => d.scrollHeight > d.clientHeight + 50 && getComputedStyle(d).overflowY !== 'visible');
      return el ? el.scrollTop : window.scrollY;
    });
  const top0 = await scroller();
  const ob = await box('Overnight oats');
  await touchDrag('Overnight oats', 6, 180);
  await page.waitForTimeout(600);
  const top1 = await scroller();
  assert.ok(top1 < top0 - 50, `vertical finger drag on a row scrolls the page (${top0} → ${top1})`);
  assert.ok(Math.abs((await box('Overnight oats')).x - ob.x) < 1, 'row did not move sideways');
  assert.ok(!(await snackbar.isVisible()), 'vertical drag deletes nothing');
  step('vertical finger drag over a row scrolls the page instead');

  await row('Lentil soup').scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  await touchDrag('Overnight oats', 120);
  await page.waitForTimeout(700);
  assert.ok(await row('Overnight oats').isVisible(), 'short touch swipe keeps it');
  assert.ok(!(await snackbar.isVisible()));
  const w = (await box('Overnight oats')).width;
  await touchDrag('Overnight oats', w * 0.7);
  await snackbar.waitFor({ timeout: 3000 });
  assert.strictEqual(await snackbar.textContent(), 'Deleted “Overnight oats”');
  await row('Overnight oats').waitFor({ state: 'detached' });
  step('finger swipe: short one springs back, long one deletes');

  // A quick flick (short but fast) also deletes; it replaces the pending undo
  await row('Lentil soup').scrollIntoViewIfNeeded();
  await touchDrag('Lentil soup', w * 0.3, 0, { steps: 6, stepDelay: 4 });
  await page.waitForFunction(() => document.body.innerText.includes('Deleted “Lentil soup”'), null, { timeout: 3000 });
  assert.deepStrictEqual(await storedNames(), ['Chili', 'Pasta bake']);
  step('quick flick deletes too; the new snackbar replaces the old one');

  // ---- 5. A delete you don't undo stays deleted after reload ----------------
  await page.waitForTimeout(5600);
  assert.ok(!(await snackbar.isVisible()), 'snackbar goes away by itself after ~5 s');
  await page.reload({ waitUntil: 'networkidle' });
  await row('Chili').waitFor();
  assert.deepStrictEqual(await shownNames(), ['Chili', 'Pasta bake']);
  assert.deepStrictEqual(await storedNames(), ['Chili', 'Pasta bake']);
  step('deletes without Undo are persisted after reload');

  // ---- 6. Mid-swipe screenshots (light and dark) -----------------------------
  if (SHOTS) {
    for (const mode of ['light', 'dark']) {
      await seed({ dark_mode_preference: mode });
      await row('Overnight oats').scrollIntoViewIfNeeded();
      await page.waitForTimeout(400);
      const b = await mouseDrag('Pasta bake', 0.3, { release: false });
      await page.waitForTimeout(250);
      await page.screenshot({ path: `${SHOTS}/swipe-${mode}-30.png` });
      for (let i = 4; i <= 6; i++) await page.mouse.move(b.x + 40 + (b.width * i) / 10, b.y + b.height / 2);
      await page.waitForTimeout(400);
      await page.screenshot({ path: `${SHOTS}/swipe-${mode}-armed.png` });
      await page.mouse.up();
      await snackbar.waitFor();
      await page.waitForTimeout(400);
      await page.screenshot({ path: `${SHOTS}/swipe-${mode}-undo.png` });
    }
    step(`screenshots in ${SHOTS}`);
  }

  assert.deepStrictEqual(errors, [], `page errors: ${JSON.stringify(errors)}`);
  await browser.close();
  console.log('\nAll recipe swipe-to-delete E2E checks passed.');
})().catch(async (e) => {
  console.error('✘', e.message);
  process.exit(1);
});
