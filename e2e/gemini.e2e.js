/**
 * End-to-end check of Gemini as the AI provider: settings card, key check,
 * and AI logging through Gemini (Google's API is stubbed: no real key or
 * network needed).
 * Needs the dev server: `npx expo start --web --port 8081`, then
 *   node e2e/gemini.e2e.js
 */
const { chromium, devices } = require('playwright');
const assert = require('assert');

const BASE = process.env.BASE_URL || 'http://localhost:8081';
const SHOTS = process.env.SHOTS_DIR;
if (!process.env.MEAL_PNG) throw new Error('Run with: npm run e2e -- gemini');
const step = (msg) => console.log(`✔ ${msg}`);
const KEY = 'AIzaSyTEST-not-a-real-key-000000000000';

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...devices['iPhone 13'], deviceScaleFactor: SHOTS ? 2 : 1 });
  const page = await ctx.newPage();
  const shot = async (name) => SHOTS && page.screenshot({ path: `${SHOTS}/${name}.png` });
  const storage = (key) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) || 'null'), key);

  const requests = [];
  await page.route('https://generativelanguage.googleapis.com/**', async (route) => {
    const req = route.request();
    requests.push({ url: req.url(), key: req.headers()['x-goog-api-key'], body: req.postData() });
    if (req.headers()['x-goog-api-key'] !== KEY) {
      return route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ error: { code: 400, message: 'API key not valid. Please pass a valid API key.' } }) });
    }
    if (req.url().includes('/models?')) {
      return route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          models: [
            { name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] },
            { name: 'models/gemini-2.5-pro', supportedGenerationMethods: ['generateContent'] },
          ],
        }),
      });
    }
    const text = JSON.stringify([
      { name: '2 scrambled eggs', calories: 182, protein: 12.6, carbs: 1.6, fat: 13.4, fiber: 0, mealType: 'Breakfast' },
      { name: 'Sourdough toast with butter', calories: 190, protein: 5, carbs: 24, fat: 8, fiber: 1.5, mealType: 'Breakfast' },
    ]);
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ candidates: [{ content: { parts: [{ text }] }, finishReason: 'STOP' }] }) });
  });

  await page.goto(BASE + '/goals', { waitUntil: 'networkidle' });
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('macro_goals', JSON.stringify({ calories: '2200', protein: '160', carbs: '220', fat: '70', fiber: '30' }));
    // Left over from when OpenAI was an option: must be ignored and removed
    localStorage.setItem('openai_api_key', JSON.stringify('sk-old'));
    localStorage.setItem('ai_provider', JSON.stringify('openai'));
  });
  await page.reload({ waitUntil: 'networkidle' });

  // ---- 1. Settings: Gemini only; a bad key is explained --------------------
  const card = page.getByLabel('AI settings');
  await card.scrollIntoViewIfNeeded();
  assert.ok(await card.getByText('No key yet: AI features are off').isVisible());
  assert.strictEqual(await card.getByText(/OpenAI/).count(), 0, 'no OpenAI option');
  await card.getByLabel('Gemini API key').fill('AIza-wrong');
  await card.getByRole('button', { name: 'Test key' }).click();
  await card.getByText(/Gemini says this API key is not valid/).waitFor();
  step('Gemini only, no OpenAI option; a wrong key gets a plain-words error');

  // ---- 2. A good key checks out and is saved on the device only -----------
  await card.getByLabel('Gemini API key').fill(KEY);
  await card.getByRole('button', { name: 'Test key' }).click();
  await card.getByText('✓ Key works · using gemini-2.5-flash').waitFor();
  assert.strictEqual(await storage('gemini_api_key'), KEY);
  await shot('gemini-settings');
  step('valid key: "Key works · using gemini-2.5-flash", saved locally');

  // ---- 3. AI log goes through Gemini ---------------------------------------
  await page.goto(BASE + '/', { waitUntil: 'networkidle' });
  assert.strictEqual(await storage('openai_api_key'), null, 'old OpenAI key removed from the device');
  assert.strictEqual(await storage('ai_provider'), null);
  await page.getByLabel('AI log: describe what you ate').click();
  await page.getByPlaceholder(/two scrambled eggs/).fill('two scrambled eggs and sourdough toast with butter');
  await page.getByText('Parse Food 🔍').click();
  await page.getByText('2 scrambled eggs').waitFor();
  const gen = requests.find((r) => r.url.includes(':generateContent'));
  assert.ok(gen, 'Gemini was called');
  assert.ok(gen.url.endsWith('/models/gemini-2.5-flash:generateContent'), gen.url);
  assert.ok(!gen.url.includes(KEY), 'key not in the URL');
  assert.strictEqual(gen.key, KEY);
  assert.match(JSON.parse(gen.body).contents[0].parts[0].text, /sourdough/);
  await page.getByText('Add All ✓').click();
  await page.getByText('Sourdough toast with butter').first().waitFor();
  const entries = await storage('food_entries');
  assert.strictEqual(entries.length, 2);
  assert.strictEqual(Math.round(entries.reduce((s, e) => s + e.calories, 0)), 372);
  step('AI log parsed by Gemini (key sent in a header) and both items logged: 372 kcal');

  // ---- 4. Photo: a 3000×2000 picture is shrunk and analysed by Gemini -------
  const MEAL = process.env.MEAL_PNG;
  requests.length = 0;
  await page.getByLabel('Photo: log food from a picture').click();
  await page.getByText('Choose from library').waitFor();
  await page.locator('input[type=file]:not([capture])').setInputFiles(MEAL);
  // "2 scrambled eggs" is already on the home list from step 3, so wait for the request itself
  for (let i = 0; i < 100 && !requests.some((r) => r.url.includes(':generateContent')); i++) await page.waitForTimeout(100);
  const photoReq = requests.find((r) => r.url.includes(':generateContent'));
  assert.ok(photoReq, 'photo sent to Gemini');
  const part = JSON.parse(photoReq.body).contents[0].parts[0].inline_data;
  assert.strictEqual(part.mime_type, 'image/jpeg');
  const dims = await page.evaluate(async (b64) => {
    const img = new Image();
    img.src = 'data:image/jpeg;base64,' + b64;
    await img.decode();
    return [img.naturalWidth, img.naturalHeight];
  }, part.data);
  assert.deepStrictEqual(dims, [1280, 853]);
  step(`photo sent to Gemini as a ${dims.join('×')} JPEG (${Math.round((part.data.length * 3) / 4 / 1024)} KB) and analysed`);

  await browser.close();
  console.log('\nGemini E2E passed');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
