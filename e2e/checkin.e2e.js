/**
 * End-to-end check of the weekly check-in: a ready check-in on Goals, picking a
 * plan, applying the new targets, snoozing, and opening it from a link.
 * Needs the dev server: `npx expo start --web --port 8081`, then
 *   node e2e/checkin.e2e.js
 */
const { chromium, devices } = require('playwright');
const assert = require('assert');

const BASE = process.env.BASE_URL || 'http://localhost:8081';
const SHOTS = process.env.SHOTS_DIR;
const step = (msg) => console.log(`✔ ${msg}`);
const DAY = 86400000;

const at = (daysAgo, hour, minute = 0) => {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  d.setHours(hour, minute, 0, 0);
  return d;
};

// 21 days eating ~2400 kcal while losing ~0.35 kg a week: maintenance ≈ 2785
const seed = () => {
  const foods = [];
  const weights = [];
  for (let d = 21; d >= 1; d--) {
    foods.push({ id: `b${d}`, name: 'Oats', calories: 800, protein: 50, carbs: 100, fat: 20, timestamp: at(d, 8).getTime(), mealType: 'Breakfast' });
    foods.push({ id: `l${d}`, name: 'Rice bowl', calories: 1600, protein: 90, carbs: 180, fat: 50, timestamp: at(d, 13).getTime(), mealType: 'Lunch' });
    weights.push({ date: 'x', weight: (90 - (21 - d) * 0.05).toFixed(2), timestamp: at(d, 7).getTime() });
  }
  return { foods, weights };
};

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...devices['iPhone 13'], deviceScaleFactor: SHOTS ? 2 : 1 });
  const page = await ctx.newPage();
  const shot = async (name) => SHOTS && page.screenshot({ path: `${SHOTS}/${name}.png` });
  const storage = (key) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) || 'null'), key);
  const card = page.getByLabel('Weekly check-in card');
  const sheet = page.getByLabel('Weekly check-in', { exact: true });

  await page.clock.setFixedTime(at(0, 9));
  await page.goto(BASE + '/goals', { waitUntil: 'networkidle' });
  await page.evaluate(({ foods, weights }) => {
    localStorage.clear();
    localStorage.setItem('macro_goals', JSON.stringify({ calories: '2000', protein: '150', carbs: '200', fat: '65', fiber: '30', fatMethod: 'calories' }));
    localStorage.setItem('body_stats', JSON.stringify({ heightCm: '180', weightKg: '89', age: '35', gender: 'Male', activityLevel: 'Moderate', goal: 'Lose Fat' }));
    localStorage.setItem('food_entries', JSON.stringify(foods));
    localStorage.setItem('weight_history', JSON.stringify(weights.reverse()));
  }, seed());
  await page.reload({ waitUntil: 'networkidle' });

  // ---- 1. Ready on first visit, plan seeded from body stats ----------------
  await card.getByText('Ready', { exact: true }).waitFor();
  await card.getByText(/^Losing 0\.\d\d kg a week$/).waitFor();
  await card.scrollIntoViewIfNeeded();
  await shot('checkin-card');
  step('Goals shows a ready check-in, plan seeded from "Lose Fat"');

  // ---- 2. Open the sheet: week summary and a recommendation ----------------
  await card.getByRole('button', { name: 'Start check-in' }).click();
  await sheet.getByText('YOUR WEEK').waitFor();
  assert.ok(await sheet.getByText('2,400', { exact: true }).isVisible(), 'average intake shown');
  assert.ok(await sheet.getByText('7/7 days', { exact: false }).isVisible());
  const kcalText = async () => (await sheet.getByText(/^[\d,]+ kcal$/).first().textContent()).replace(/[^\d]/g, '');
  const lose05 = Number(await kcalText());
  assert.ok(lose05 > 2000 && lose05 < 2600, `lose 0.5%/wk target plausible: ${lose05}`);
  if (SHOTS) {
    // A frozen clock stalls the fade-in: let time run briefly for the screenshot
    await page.clock.setSystemTime(at(0, 9));
    await page.waitForTimeout(600);
    await shot('checkin-sheet');
  }
  step(`sheet shows the week (2,400 kcal avg, 7/7 days) and a ${lose05} kcal target`);

  // ---- 3. Changing the plan updates the target live ------------------------
  await sheet.getByLabel('1% of body weight per week').click();
  const lose1 = Number(await kcalText());
  assert.ok(lose1 < lose05, `faster loss lowers calories (${lose1} < ${lose05})`);
  await sheet.getByLabel('Maintain weight').click();
  await sheet.getByText('Hold weight').waitFor();
  const maintain = Number(await kcalText());
  assert.ok(maintain > lose05, `maintain is higher (${maintain})`);
  await sheet.getByLabel('Lose weight').click();
  await sheet.getByLabel('0.5% of body weight per week').click();
  await sheet.getByLabel('Target weight in kg').fill('84,5');
  await sheet.getByLabel('Target weight in kg').blur();
  const plan = await storage('weight_plan');
  assert.deepStrictEqual(plan, { goal: 'lose', ratePct: 0.5, targetWeightKg: 84.5 });
  step(`plan changes are live: 1%/wk ${lose1}, maintain ${maintain}; plan saved with target 84.5 kg`);

  // ---- 4. Apply: goals updated, history recorded, card settles -------------
  await sheet.getByRole('button', { name: 'Apply new targets' }).click();
  await card.getByText('✓ New targets applied').waitFor();
  const goals = await storage('macro_goals');
  assert.strictEqual(goals.calories, String(lose05));
  assert.ok(Number(goals.protein) >= 190 && Number(goals.protein) <= 200, `protein ~2.2 g/kg: ${goals.protein}`);
  assert.strictEqual(goals.fatMethod, 'calories', 'other goal settings kept');
  const history = await storage('checkin_history');
  assert.strictEqual(history.length, 1);
  assert.strictEqual(history[0].previous.calories, 2000);
  assert.strictEqual(await card.getByText('Ready', { exact: true }).count(), 0);
  step(`applied: calories ${goals.calories}, protein ${goals.protein} g; history recorded; no longer "Ready"`);

  // ---- 5. Not due for a week -----------------------------------------------
  await page.clock.setFixedTime(new Date(at(0, 9).getTime() + 3 * DAY));
  await page.reload({ waitUntil: 'networkidle' });
  await card.getByText('Next check-in in 4 days').waitFor();
  step('three days later: "Next check-in in 4 days"');

  // ---- 6. Due again; "Not now" snoozes it for a day ------------------------
  await page.clock.setFixedTime(new Date(at(0, 9).getTime() + 7 * DAY));
  await page.goto(BASE + '/', { waitUntil: 'networkidle' });
  const homeCard = page.getByLabel('Weekly check-in ready, review new targets');
  await homeCard.waitFor();
  if (SHOTS) {
    await page.clock.setSystemTime(new Date(at(0, 9).getTime() + 7 * DAY));
    await page.waitForTimeout(300);
    await shot('checkin-home');
  }
  await homeCard.click();
  await sheet.getByText('NEW DAILY TARGETS').waitFor();
  await sheet.getByRole('button', { name: 'Not now' }).click();
  await card.getByText('Ready', { exact: true }).waitFor({ state: 'detached' });
  assert.ok((await storage('checkin_snoozed_until')) > Date.now());
  await page.goto(BASE + '/', { waitUntil: 'networkidle' });
  await page.getByLabel("Today's status").waitFor();
  assert.strictEqual(await homeCard.count(), 0, 'home card hidden while snoozed');
  step('a week later home shows "check-in ready", which opens it; "Not now" snoozes it everywhere');

  // ---- 7. A link opens the sheet directly ----------------------------------
  await page.goto(BASE + '/goals?checkin=' + Date.now(), { waitUntil: 'networkidle' });
  await sheet.getByText('NEW DAILY TARGETS').waitFor();
  step('/goals?checkin=… opens the check-in');

  await browser.close();
  console.log('\nWeekly check-in E2E passed');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
