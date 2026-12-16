import { simulateUser } from '../test/simulate';
import { CheckinRecord, currentWeight, macrosFor, proposeCheckin, weekSummary, WeightPlan } from '@/utils/checkin';

const DAY = 86400000;
const lose: WeightPlan = { goal: 'lose', ratePct: 0.5 };
const goals = { calories: '2000', protein: '150', carbs: '200', fat: '65', fiber: '30' };

describe('macrosFor', () => {
  it('adds up to the calories, with protein by goal and a fat floor', () => {
    for (const [kcal, kg, goal] of [[2200, 80, 'lose'], [3000, 75, 'gain'], [1500, 60, 'maintain'], [1300, 95, 'lose']] as const) {
      const m = macrosFor(kcal, kg, goal);
      const sum = m.protein * 4 + m.carbs * 4 + m.fat * 9;
      expect(Math.abs(sum - kcal)).toBeLessThanOrEqual(15 + (m.carbs === 0 ? 400 : 0));
      expect(m.fat).toBeGreaterThanOrEqual(Math.round(0.6 * kg));
    }
    expect(macrosFor(2200, 80, 'lose').protein).toBe(176); // 2.2 g/kg
    expect(macrosFor(2200, 80, 'lose').fat).toBe(64); // 0.8 g/kg beats 25% of 2200 (61 g)
  });
});

describe('proposeCheckin', () => {
  it('sets calories from the measured maintenance and the planned rate', () => {
    const u = simulateUser(7, { days: 56 });
    const p = proposeCheckin({ foods: u.foods, weights: u.weights, stats: u.stats, plan: lose, currentGoals: goals, history: [], now: u.now });
    expect(p.canRecommend).toBe(true);
    expect(p.estimate.basis).not.toBe('formula');
    const planned = (-0.005 * p.weightKg! * 7700) / 7;
    expect(p.plannedKgPerWeek).toBeCloseTo(-0.005 * p.weightKg!, 5);
    expect(Math.abs(p.targets!.calories - (p.estimate.tdee! + planned))).toBeLessThanOrEqual(5);
    expect(p.changeKcal).toBe(p.targets!.calories - 2000);
    expect(p.due).toBe(true);
  });

  it('lands close to what each simulated user really needs', () => {
    const errs: number[] = [];
    for (let seed = 1; seed <= 150; seed++) {
      const u = simulateUser(seed, { days: 56 });
      const p = proposeCheckin({ foods: u.foods, weights: u.weights, stats: u.stats, plan: lose, currentGoals: goals, history: [], now: u.now });
      if (p.limitedBy) continue;
      const ideal = u.trueTdeeEnd + (-0.005 * p.weightKg! * 7700) / 7;
      errs.push(Math.abs(p.targets!.calories - ideal));
    }
    const mean = errs.reduce((a, b) => a + b, 0) / errs.length;
    expect(errs.length).toBeGreaterThan(120);
    expect(mean).toBeLessThan(150);
  });

  it('never goes below the safety floor or past a 25% deficit', () => {
    const p = proposeCheckin({
      foods: [], weights: [{ weight: '52', timestamp: Date.now() - DAY }],
      stats: { heightCm: 155, weightKg: 52, age: 60, gender: 'Female', activityLevel: 'Sedentary' },
      plan: { goal: 'lose', ratePct: 1 }, currentGoals: goals, history: [],
    });
    expect(p.estimate.basis).toBe('formula');
    expect(p.targets!.calories).toBeGreaterThanOrEqual(1200);
    expect(p.limitedBy).not.toBeNull();
  });

  it('switches to maintenance once the target weight is reached', () => {
    const u = simulateUser(3, { days: 28 });
    const w = currentWeight(u.weights, u.stats, u.now)!;
    const p = proposeCheckin({ foods: u.foods, weights: u.weights, stats: u.stats, plan: { goal: 'lose', ratePct: 0.5, targetWeightKg: w + 1 }, currentGoals: goals, history: [], now: u.now });
    expect(p.reachedTarget).toBe(true);
    expect(p.plan.goal).toBe('maintain');
    expect(p.plannedKgPerWeek).toBe(0);
    expect(Math.abs(p.targets!.calories - p.estimate.tdee!)).toBeLessThanOrEqual(5);
  });

  it('is due once a week', () => {
    const u = simulateUser(5, { days: 28 });
    const rec = (daysAgo: number) => [{ at: u.now - daysAgo * DAY } as CheckinRecord];
    const at = (h: CheckinRecord[]) => proposeCheckin({ foods: u.foods, weights: u.weights, stats: u.stats, plan: lose, currentGoals: goals, history: h, now: u.now });
    expect(at(rec(3))).toMatchObject({ due: false, daysUntilDue: 4 });
    expect(at(rec(7))).toMatchObject({ due: true, daysUntilDue: 0 });
  });

  it('explains what is missing when it cannot recommend', () => {
    const p = proposeCheckin({ foods: [], weights: [], stats: null, plan: lose, currentGoals: goals, history: [] });
    expect(p.canRecommend).toBe(false);
    expect(p.blocker).toMatch(/weigh-in|body stats/);
  });
});

describe('weekSummary', () => {
  it('counts complete days and the change between weekly averages', () => {
    const now = new Date(2026, 11, 16, 9).getTime();
    const day = (n: number, h = 12) => new Date(2026, 11, 16 - n, h).getTime();
    const foods = [1, 2, 3, 4, 5].map((n) => ({ calories: 2000, timestamp: day(n) }));
    const weights = [
      ...[8, 9, 10, 12].map((n) => ({ weight: '81.0', timestamp: day(n, 7) })),
      ...[0, 2, 4].map((n) => ({ weight: '80,4', timestamp: day(n, 7) })),
    ];
    const s = weekSummary(foods, weights, now);
    expect(s.loggedDays).toBe(5);
    expect(s.avgIntake).toBe(2000);
    expect(s.weightChangeKg).toBeCloseTo(-0.6, 5);
  });
});
