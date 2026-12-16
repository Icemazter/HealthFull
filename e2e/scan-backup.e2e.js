/**
 * End-to-end checks for barcode scanning and backup/restore in the web app.
 * Needs the dev server (`npx expo start --web --port 8081`) and a fake camera
 * video of a barcode: `python3 e2e/make-barcode-video.py` then
 *   BARCODE_Y4M=$PWD/barcode.y4m node e2e/scan-backup.e2e.js
 */
const { chromium, devices } = require('playwright');
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const BASE = process.env.BASE_URL || 'http://localhost:8081';
const Y4M = process.env.BARCODE_Y4M;
const step = (m) => console.log(`✔ ${m}`);
if (!Y4M) throw new Error('Set BARCODE_Y4M (see header)');

const product = {
  status: 1,
  product: {
    product_name: 'Test Protein Bar', brands: 'Acme,Other', serving_quantity: '30', categories_tags: ['en:snacks'],
    // kJ only + a per-serving value that must be ignored
    nutriments: { 'energy-kj_100g': 1674, proteins_100g: 30, carbohydrates_100g: 40, fat_100g: 10, fiber_100g: 5, proteins: 9 },
  },
};

async function open(lookupBody) {
  const browser = await chromium.launch({
    args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${Y4M}`],
  });
  const ctx = await browser.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 1, permissions: ['camera'], acceptDownloads: true });
  const page = await ctx.newPage();
  const state = { lookups: 0, dialogs: [] };
  await page.route('**/world.openfoodfacts.org/**', async (route) => {
    state.lookups++;
    await new Promise((r) => setTimeout(r, 300));
    route.fulfill({ contentType: 'application/json', body: JSON.stringify(lookupBody) });
  });
  page.on('dialog', (d) => {
    state.dialogs.push(d.message());
    d.accept();
  });
  return { browser, page, state };
}

(async () => {
  // ---- scan: one lookup, kJ fallback, serving default, units ---------------
  {
    const { browser, page, state } = await open(product);
    await page.goto(BASE + '/');
    await page.evaluate(() => localStorage.clear());
    await page.goto(BASE + '/scan');
    const add = page.getByText(/^✓ Add/);
    await add.waitFor({ timeout: 30000 });
    await page.waitForTimeout(2000); // camera keeps seeing the barcode
    assert.strictEqual(state.lookups, 1, 'one lookup per barcode');
    assert.strictEqual(await add.innerText(), '✓ Add 30g · 120 kcal, 9g P');
    step('one lookup; kJ-only product = 400 kcal/100 g; defaults to one 30 g serving');
    await page.getByText('2× serving').click();
    await page.getByText('tbsp', { exact: true }).first().click();
    assert.strictEqual(await add.innerText(), '✓ Add 4tbsp · 240 kcal, 18g P');
    await page.getByText('g', { exact: true }).first().click();
    await add.click();
    await page.waitForTimeout(800);
    const entries = await page.evaluate(() => JSON.parse(localStorage.getItem('food_entries')));
    assert.strictEqual(Math.round(entries[0].calories), 240);
    assert.strictEqual(entries[0].protein, 18);
    const lib = await page.evaluate(() => JSON.parse(localStorage.getItem('food_library')));
    assert.strictEqual(lib[0].barcode, '7310000000010');
    step('2 servings logged as 240 kcal / 18 g protein; unit switch keeps the amount; product remembered');

    // repeat scan comes from the library, without the network
    await page.goto(BASE + '/scan');
    await add.waitFor({ timeout: 30000 });
    assert.strictEqual(state.lookups, 1, 'second scan served from library');
    step('repeat scan is instant and offline (no lookup)');
    await browser.close();
  }

  // ---- unknown barcode: one prompt, manual entry, remembered ---------------
  {
    const { browser, page, state } = await open({ status: 0 });
    await page.goto(BASE + '/');
    await page.evaluate(() => localStorage.clear());
    await page.goto(BASE + '/scan');
    await page.getByText('Add food', { exact: true }).waitFor({ timeout: 30000 });
    await page.waitForTimeout(2000);
    assert.strictEqual(state.lookups, 1, 'no lookup loop');
    assert.strictEqual(state.dialogs.length, 1);
    await page.getByText('✏️ Label / quick add').click();
    await page.getByLabel('Food name').fill('Local bakery bun');
    await page.getByLabel('Calories (kcal)').fill('300');
    await page.getByLabel('Amount (g)').fill('80');
    await page.getByText('Log it', { exact: true }).click();
    await page.waitForTimeout(800);
    const lib = await page.evaluate(() => JSON.parse(localStorage.getItem('food_library')));
    assert.deepStrictEqual([lib[0].name, lib[0].barcode], ['Local bakery bun', '7310000000010']);
    step('unknown barcode: single prompt, typed label saved under that barcode for next time');
    await browser.close();
  }

  // ---- backup round trip -------------------------------------------------
  {
    const { browser, page, state } = await open(product);
    await page.goto(BASE + '/');
    await page.evaluate(() => {
      localStorage.clear();
      localStorage.setItem('food_entries', JSON.stringify([{ id: '1', name: 'X', calories: 500, protein: 1, carbs: 1, fat: 1, timestamp: Date.now() - 864e5 }]));
      localStorage.setItem('openai_api_key', JSON.stringify('sk-secret'));
    });
    await page.goto(BASE + '/goals', { waitUntil: 'networkidle' });
    await page.getByText('Export backup').scrollIntoViewIfNeeded();
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByText('Export backup').click()]);
    const file = path.join(os.tmpdir(), dl.suggestedFilename());
    await dl.saveAs(file);
    const backup = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.ok(!('openai_api_key' in backup.data), 'API key not exported');
    await page.evaluate(() => localStorage.removeItem('food_entries'));
    await page.reload({ waitUntil: 'networkidle' });
    await page.getByText('Restore…').scrollIntoViewIfNeeded();
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByText('Restore…').click()]);
    await chooser.setFiles(file);
    await page.waitForTimeout(1000);
    const restored = await page.evaluate(() => JSON.parse(localStorage.getItem('food_entries')));
    assert.strictEqual(restored.length, 1);
    assert.ok(state.dialogs.some((d) => d.startsWith('Restore backup?')));
    step('backup exported without API key and restored after data loss');
    await browser.close();
  }

  console.log('\nAll scan/backup E2E checks passed.');
})().catch((e) => {
  console.error('✘', e.message);
  process.exit(1);
});
