/**
 * End-to-end check of the home screen's daily status card: morning weigh-in,
 * streak, and the nudge changing with time of day.
 * Needs the dev server: `npx expo start --web --port 8081`, then
 *   node e2e/daily-status.e2e.js
 */
const { chromium, devices } = require('playwright');
const assert = require('assert');

const BASE = process.env.BASE_URL || 'http://localhost:8081';
const SHOTS = process.env.SHOTS_DIR;
const step = (msg) => console.log(`✔ ${msg}`);

const at = (daysAgo, hour, minute = 0) => {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  d.setHours(hour, minute, 0, 0);
  return d;
};

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...devices['iPhone 13'], deviceScaleFactor: SHOTS ? 2 : 1 });
  const page = await ctx.newPage();
  const shot = async (name) => SHOTS && page.screenshot({ path: `${SHOTS}/${name}.png` });
  const storage = (key) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) || 'null'), key);
  const card = page.getByLabel("Today's status");

  // ---- 1. Morning, 3-day streak, last weigh-in 5 days ago -----------------
  await page.clock.setFixedTime(at(0, 7, 30));
  await page.goto(BASE + '/', { waitUntil: 'networkidle' });
  await page.evaluate(
    ({ entries, weights }) => {
      localStorage.clear();
      localStorage.setItem('macro_goals', JSON.stringify({ calories: 2000, protein: 150, carbs: 200, fat: 65, fiber: 30 }));
      localStorage.setItem('food_entries', JSON.stringify(entries));
      localStorage.setItem('weight_history', JSON.stringify(weights));
    },
    {
      entries: [1, 2, 3].map((d) => ({
        id: `e${d}`, name: 'Oats', calories: 1900, protein: 120, carbs: 200, fat: 60, timestamp: at(d, 12).getTime(), mealType: 'Lunch',
      })),
      weights: [{ date: 'x', weight: '82.0', timestamp: at(5, 7).getTime() }],
    },
  );
  await page.reload({ waitUntil: 'networkidle' });
  await card.getByText('Morning weigh-in').waitFor();
  assert.ok(await card.getByText(/Last weigh-in was 5 days ago/).isVisible());
  assert.ok(await page.getByLabel(/3 day logging streak, log today to keep it/).isVisible(), 'streak shown as at risk');
  await shot('status-morning');
  step('morning: weigh-in prompt with gap, 3-day streak at risk');

  // ---- 2. Save weight with a decimal comma ---------------------------------
  const save = card.getByRole('button', { name: 'Save weight' });
  assert.ok(await save.isDisabled(), 'save disabled while empty');
  await card.getByLabel("Today's weight in kg").fill('81,6');
  await save.click();
  await card.getByText('2000 kcal left').waitFor();
  const weights = await storage('weight_history');
  assert.deepStrictEqual([weights.length, weights[0].weight], [2, '81.6']);
  step('weight 81,6 saved as 81.6 kg; card moves on to calories left');

  // ---- 3. Evening without logging: streak at risk, Log opens the add sheet --
  await page.clock.setFixedTime(at(0, 20));
  await page.reload({ waitUntil: 'networkidle' });
  await card.getByText('Keep your 3-day streak').waitFor();
  await card.getByRole('button', { name: '+ Log food' }).click();
  await page.getByLabel('Search ingredients').waitFor();
  await page.getByLabel('Choose Banana').click();
  await page.getByLabel('Amount in g').fill('200');
  await page.getByText('Log it', { exact: true }).click();
  await page.getByLabel(/4 day logging streak$/).waitFor();
  await page.getByLabel('Search ingredients').waitFor({ state: 'detached' });
  // A frozen clock stalls the sheet's fade-out animation, so reload for the screenshot
  await page.reload({ waitUntil: 'networkidle' });
  await page.getByLabel(/4 day logging streak$/).waitFor();
  await shot('status-evening');
  step('evening: streak warning; logging from the card extends the streak to 4');

  // ---- 4. Afternoon protein nudge ------------------------------------------
  await page.clock.setFixedTime(at(0, 16));
  await page.reload({ waitUntil: 'networkidle' });
  const txt = await card.innerText();
  assert.match(txt, /g protein to go/);
  step(`afternoon: ${txt.split('\n')[0]}`);

  await browser.close();
  console.log('\nAll daily status E2E checks passed.');
})().catch((e) => {
  console.error('✘', e.message);
  process.exit(1);
});
