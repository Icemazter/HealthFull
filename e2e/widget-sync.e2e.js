/**
 * End-to-end check of widget sync: Goals card → /api/widget (the real handler
 * from server/widget-sync.ts, run in-process) → what the widget would read.
 * Needs the dev server: `npx expo start --web --port 8081`, then
 *   node e2e/widget-sync.e2e.js
 */
const { chromium, devices } = require('playwright');
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { transform } = require('sucrase');

const BASE = process.env.BASE_URL || 'http://localhost:8081';
const SHOTS = process.env.SHOTS_DIR;
const step = (msg) => console.log(`✔ ${msg}`);

// Load the TypeScript handler as CommonJS
const src = fs.readFileSync(path.join(__dirname, '..', 'server', 'widget-sync.ts'), 'utf8');
const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'widget-sync-')), 'widget-sync.js');
fs.writeFileSync(out, transform(src, { transforms: ['typescript', 'imports'] }).code);
const server = require(out);

(async () => {
  const data = new Map();
  let store = null; // storage not set up yet
  const memory = { get: async (k) => data.get(k) ?? null, set: async (k, v) => void data.set(k, v) };
  const read = async (id) => (await server.handleGet(new Request(`${BASE}/api/widget?id=${id}`), memory)).json();

  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...devices['iPhone 13'], deviceScaleFactor: SHOTS ? 2 : 1, permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await ctx.newPage();
  page.on('dialog', (d) => d.accept());
  const posts = [];
  await page.route('**/api/widget**', async (route) => {
    const r = route.request();
    const request = new Request(r.url(), { method: r.method(), body: r.method() === 'POST' ? r.postData() : undefined });
    const res = r.method() === 'POST' ? await server.handlePost(request, store) : await server.handleGet(request, store);
    if (r.method() === 'POST') posts.push(JSON.parse(r.postData()));
    await route.fulfill({ status: res.status, contentType: 'application/json', body: await res.text() });
  });
  const storage = (key) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) || 'null'), key);

  // ---- 1. Turn on before storage exists: clear waiting state ---------------
  await page.goto(BASE + '/', { waitUntil: 'networkidle' });
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('macro_goals', JSON.stringify({ calories: '2200', protein: '160', carbs: '200', fat: '70', fiber: '30' }));
  });
  await page.goto(BASE + '/goals', { waitUntil: 'networkidle' });
  const turnOn = page.getByRole('button', { name: 'Turn on widget sync' });
  await turnOn.scrollIntoViewIfNeeded();
  await turnOn.click();
  await page.getByText(/^Waiting for storage: your site has no database settings yet/).waitFor();
  const sync = await storage('widget_sync');
  assert.match(sync.id, /^[a-f0-9]{32}$/);
  assert.ok(await page.getByText(sync.id).isVisible(), 'code shown');
  step('turned on without storage: code shown, waiting message');

  // ---- 2. Storage appears: Sync now works, widget can read it --------------
  store = memory;
  await page.getByRole('button', { name: 'Sync now' }).click();
  await page.getByText('Synced just now').waitFor();
  let snap = await read(sync.id);
  assert.deepStrictEqual([snap.kcalEaten, snap.kcalGoal, snap.proteinGoal], [0, 2200, 160]);
  await page.getByRole('button', { name: 'Copy code' }).click();
  assert.strictEqual(await page.evaluate(() => navigator.clipboard.readText()), sync.id);
  if (SHOTS) {
    await page.getByText('Synced just now').scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${SHOTS}/widget-sync-card.png` });
  }
  step('storage set up: synced, widget reads 0 / 2200 kcal; code copies');

  // ---- 3. Logging food on Home syncs by itself ------------------------------
  await page.goto(BASE + '/', { waitUntil: 'networkidle' });
  await page.getByText('+ Add', { exact: true }).click();
  await page.getByLabel('Choose Banana').click();
  await page.getByLabel('Amount in g').fill('120');
  await page.getByText('Log it', { exact: true }).click();
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('widget_sync')).lastHash?.includes('"kcalEaten":107'), null, { timeout: 10000 });
  snap = await read(sync.id);
  assert.strictEqual(snap.kcalEaten, 107);
  assert.ok(!JSON.stringify(posts).includes('Banana'), 'no food names leave the phone');
  step('logging a banana updates the widget summary to 107 kcal; no food names sent');

  // ---- 4. Turned off: no more sends -----------------------------------------
  await page.goto(BASE + '/goals', { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Turn off' }).click();
  await page.getByRole('button', { name: 'Turn on widget sync' }).waitFor();
  const before = posts.length;
  await page.evaluate(() => {
    const e = JSON.parse(localStorage.getItem('food_entries'));
    e.push({ id: 'z', name: 'x', calories: 500, protein: 0, carbs: 0, fat: 0, timestamp: Date.now() });
    localStorage.setItem('food_entries', JSON.stringify(e));
  });
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(2500);
  assert.strictEqual(posts.length, before);
  step('turned off: nothing more is sent');

  await browser.close();
  console.log('\nAll widget sync E2E checks passed.');
})().catch((e) => {
  console.error('✘', e.message);
  process.exit(1);
});
