/**
 * End-to-end check of the app staying open over midnight: yesterday's food must
 * leave "today", and "Clear today's entries" must not touch it. Also checks
 * that the pre-rendered page hydrates cleanly on a later date than the build.
 * Needs a production export served at BASE_URL (hydration only happens there).
 *   node e2e/day-rollover.e2e.js
 */
const { chromium, devices } = require('playwright');
const assert = require('assert');

const BASE = process.env.BASE_URL || 'http://localhost:8081';
const step = (msg) => console.log(`✔ ${msg}`);
const entry = (id, iso) => ({ id, name: id, calories: 700, protein: 40, carbs: 50, fat: 20, fiber: 5, timestamp: Date.parse(iso), mealType: 'Dinner' });

const setVisible = (page, visible) =>
  page.evaluate((v) => {
    Object.defineProperty(document, 'hidden', { value: !v, configurable: true });
    Object.defineProperty(document, 'visibilityState', { value: v ? 'visible' : 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  }, visible);

(async () => {
  const browser = await chromium.launch();
  const open = async (iso) => {
    const ctx = await browser.newContext({ ...devices['iPhone 13'], timezoneId: 'Europe/Stockholm', serviceWorkers: 'block' });
    const page = await ctx.newPage();
    page.errors = [];
    page.on('pageerror', (e) => page.errors.push(e.message));
    page.on('dialog', (d) => d.accept());
    await page.clock.install({ time: new Date(iso) });
    await page.addInitScript((foods) => {
      if (!localStorage.getItem('food_entries')) localStorage.setItem('food_entries', JSON.stringify(foods));
    }, [entry('Late dinner', '2027-03-10T19:00:00+01:00')]);
    await page.goto(BASE + '/', { waitUntil: 'load' });
    await page.clock.runFor(1000);
    return page;
  };

  // ---- 1. Resumed the next morning ------------------------------------------
  let page = await open('2027-03-10T21:00:00+01:00');
  await page.getByText('Late dinner').waitFor();
  assert.ok(await page.getByText('Wednesday, 10 Mar').isVisible());
  assert.deepStrictEqual(page.errors.filter((m) => /React error|hydrat/i.test(m)), [], 'no hydration mismatch');
  step('pre-rendered page hydrates cleanly on another day than it was built');

  await setVisible(page, false);
  await page.clock.setSystemTime(new Date('2027-03-11T08:00:00+01:00'));
  await setVisible(page, true);
  await page.clock.runFor(1000);
  assert.ok(await page.getByText('Thursday, 11 Mar').isVisible());
  assert.strictEqual(await page.getByText('Late dinner').count(), 0, "yesterday's dinner is gone from today");
  await page.getByText('Nothing logged yet today').waitFor();
  assert.strictEqual(await page.getByText("Clear today's entries").count(), 0);
  const kept = await page.evaluate(() => JSON.parse(localStorage.getItem('food_entries')).length);
  assert.strictEqual(kept, 1, 'still in the history');
  step('reopened next morning: a fresh day, history kept');
  await page.context().close();

  // ---- 2. Open on the screen across midnight --------------------------------
  page = await open('2027-03-10T23:59:50+01:00');
  await page.getByText('Late dinner').waitFor();
  await page.clock.runFor(15_000);
  assert.strictEqual(await page.getByText('Late dinner').count(), 0);
  assert.ok(await page.getByText('Thursday, 11 Mar').isVisible());
  step('open across midnight: rolls over by itself');

  await browser.close();
  console.log('\nDay rollover E2E passed');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
