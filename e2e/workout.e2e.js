/**
 * End-to-end check of logging a workout: start from a routine, complete a set,
 * finish, and find it in the history; custom exercises show up too.
 * Needs the app served at BASE_URL (default http://localhost:8081), then
 *   node e2e/workout.e2e.js
 */
const { chromium, devices } = require('playwright');
const assert = require('assert');

const BASE = process.env.BASE_URL || 'http://localhost:8081';
const step = (msg) => console.log(`✔ ${msg}`);

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...devices['iPhone 13'] });
  const page = await ctx.newPage();
  page.on('dialog', (d) => d.accept());
  const storage = (key) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) || 'null'), key);

  await page.goto(BASE + '/explore', { waitUntil: 'load' });
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('custom_exercises', JSON.stringify([{ id: 'custom_1', name: 'Sandbag Carry', primary: 'Core' }]));
    localStorage.setItem(
      'workout_routines',
      JSON.stringify([{ id: 'r1', name: 'Push day', exercises: ['bench-press', 'dumbbell-press'], createdAt: 1 }]),
    );
  });
  await page.reload({ waitUntil: 'load' });

  // ---- 1. A routine fills in its exercises ---------------------------------
  await page.getByText('Push day').click();
  await page.getByText('Bench Press', { exact: true }).waitFor();
  assert.ok(await page.getByText('Dumbbell Press', { exact: true }).isVisible());
  step('starting a routine fills in its exercises');

  // ---- 2. A custom exercise shows up in the workout -------------------------
  await page.getByText('+ Add Exercise').click();
  await page.getByText(/Sandbag Carry/).click();
  await page.getByText('Sandbag Carry', { exact: true }).waitFor();
  assert.strictEqual(await page.getByPlaceholder('kg').count(), 3);
  step('a custom exercise can be logged');

  // ---- 3. Finish saves the completed set ------------------------------------
  await page.getByPlaceholder('kg').last().fill('60');
  await page.getByPlaceholder('reps').last().fill('8');
  await page.getByRole('checkbox', { name: 'Set 1 done' }).last().click();
  await page.getByRole('button', { name: 'Finish workout' }).click();
  await page.getByText('Activity', { exact: true }).waitFor();
  const saved = await storage('workout_history');
  assert.strictEqual(saved.length, 1);
  assert.strictEqual(saved[0].exercises.length, 1, 'only exercises with a completed set are kept');
  assert.deepStrictEqual(
    [saved[0].exercises[0].exerciseId, saved[0].exercises[0].sets[0].weight, saved[0].exercises[0].sets[0].reps],
    ['custom_1', 60, 8],
  );
  step('Finish saves the workout');

  // ---- 4. …and it is in the history -----------------------------------------
  await page.goto(BASE + '/history', { waitUntil: 'load' });
  await page.getByText('Sandbag Carry').waitFor();
  step('the workout is in the history');

  await browser.close();
  console.log('\nWorkout E2E passed');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
