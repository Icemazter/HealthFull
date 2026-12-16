import { estimateTdee, formulaTdee, projectedKgPerWeek } from '@/utils/tdee';
import { simulateUser, summarizeErrors } from '../test/simulate';

const DAY = 86400000;
const now = new Date(2026, 5, 30, 9).getTime();
const midnight = new Date(2026, 5, 30).getTime();

const stats = { heightCm: '180', weightKg: '85', age: '35', gender: 'Male' as const, activityLevel: 'Moderate' as const };

function cleanData(days: number, intake: number, kgPerWeek: number, startKg = 85) {
  const foods = [];
  const weights = [];
  for (let d = days; d >= 1; d--) {
    foods.push({ calories: intake, timestamp: midnight - d * DAY + 12 * 3600e3 });
    weights.push({ weight: (startKg + ((days - d) * kgPerWeek) / 7).toFixed(3), timestamp: midnight - d * DAY + 7 * 3600e3 });
  }
  return { foods, weights };
}

describe('estimateTdee: mechanics', () => {
  it('recovers maintenance exactly from noise-free data', () => {
    const { foods, weights } = cleanData(28, 2500, -0.5);
    const r = estimateTdee(foods, weights, null, now);
    expect(r.basis).toBe('data');
    expect(r.dataTdee).toBeCloseTo(2500 + (0.5 / 7) * 7700, -1); // 3050
    expect(r.trendKgPerWeek).toBeCloseTo(-0.5, 3);
  });

  it('uses the formula alone before there is enough data', () => {
    const r = estimateTdee([], [], stats, now);
    expect(r.basis).toBe('formula');
    expect(r.tdee).toBe(Math.round(formulaTdee(stats)! / 10) * 10);
    expect(r.missing.length).toBeGreaterThan(0);
  });

  it('returns nothing without stats or data', () => {
    expect(estimateTdee([], [], null, now).tdee).toBeNull();
  });

  it('ignores partly logged days and today', () => {
    const { foods, weights } = cleanData(21, 2400, 0);
    foods.push({ calories: 500, timestamp: midnight - 3 * DAY + 13 * 3600e3 }); // adds to an existing day: 2900
    foods.push({ calories: 300, timestamp: midnight + 8 * 3600e3 }); // today
    const withPartial = [...foods.filter((f) => f.timestamp < midnight - 5 * DAY || f.timestamp >= midnight - 4 * DAY)];
    withPartial.push({ calories: 700, timestamp: midnight - 5 * DAY + 9 * 3600e3 }); // forgot to log most of that day
    const r = estimateTdee(withPartial, weights, null, now);
    expect(r.loggedDays).toBe(20);
    expect(r.avgIntake).toBeGreaterThan(2400);
    expect(r.avgIntake).toBeLessThan(2450);
  });

  it('reads decimal-comma weights', () => {
    const { foods, weights } = cleanData(21, 2200, -0.3);
    const comma = weights.map((w) => ({ ...w, weight: String(w.weight).replace('.', ',') }));
    expect(estimateTdee(foods, comma, null, now).dataTdee).toBe(estimateTdee(foods, weights, null, now).dataTdee);
  });

  it('moves from formula to data as data accumulates', () => {
    const { foods, weights } = cleanData(56, 3000, 0);
    const early = estimateTdee(foods.slice(-10), weights.slice(-10), stats, now);
    const late = estimateTdee(foods, weights, stats, now);
    expect(late.dataWeight).toBeGreaterThan(early.dataWeight);
    expect(Math.abs(late.tdee! - 3000)).toBeLessThan(Math.abs(early.tdee! - 3000));
  });
});

describe('estimateTdee: accuracy on simulated users', () => {
  const N = 300;
  const run = (days: number, opts = {}) => {
    const err: number[] = [];
    const formulaErr: number[] = [];
    let covered = 0;
    for (let s = 1; s <= N; s++) {
      const u = simulateUser(s * 7919 + days * 31, { days, ...opts });
      const r = estimateTdee(u.foods, u.weights, u.stats, u.now);
      err.push(r.tdee! - u.trueTdeeEnd);
      formulaErr.push(r.formulaTdee! - u.trueTdeeEnd);
      if (Math.abs(r.tdee! - u.trueTdeeEnd) <= r.plusMinus!) covered++;
    }
    return { est: summarizeErrors(err), formula: summarizeErrors(formulaErr), coverage: covered / N };
  };

  it.each([
    [14, 230],
    [28, 165],
    [56, 95],
  ])('typical logging, %i days: mean error under %i kcal and better than the formula', (days, maxMae) => {
    const r = run(days);
    expect(r.est.mae).toBeLessThan(maxMae);
    expect(r.est.mae).toBeLessThan(r.formula.mae);
    expect(Math.abs(r.est.bias)).toBeLessThan(40);
    // the ± shown to the user is honest (about 68% should fall inside 1 SD)
    expect(r.coverage).toBeGreaterThan(0.55);
    expect(r.coverage).toBeLessThan(0.85);
  });

  it('stays usable with messy logging (25% days missed, sparse weigh-ins)', () => {
    const r = run(28, { missRate: 0.25, partialRate: 0.12, weighInRate: 0.4, waterSd: 0.9 });
    expect(r.est.mae).toBeLessThan(230);
    expect(r.est.mae).toBeLessThan(r.formula.mae);
  });

  it('is not misled when the body-stats formula is far off', () => {
    const r = run(56, { formulaErrSd: 500 });
    expect(r.est.mae).toBeLessThan(110);
  });

  it('with consistent under-logging, goals based on it still hit the intended rate', () => {
    // Nobody can see food they didn't log, but because the estimate is
    // relative to *logged* intake, eating "goal" by the log still works.
    const errs: number[] = [];
    for (let s = 1; s <= 200; s++) {
      const u = simulateUser(s * 31 + 5, { days: 56, underLog: 0.15 });
      const r = estimateTdee(u.foods, u.weights, u.stats, u.now);
      const loggedGoal = r.tdee! - 500;
      const actualEaten = loggedGoal / 0.85;
      const realKgPerWeek = ((actualEaten - u.trueTdeeEnd) * 7) / 7700;
      errs.push(projectedKgPerWeek(loggedGoal, r.tdee!) - realKgPerWeek);
    }
    expect(Math.abs(summarizeErrors(errs).bias)).toBeLessThan(0.1); // kg/week
  });
});
