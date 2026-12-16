/**
 * Synthetic users for validating the expenditure estimate. Each user has a
 * known true maintenance; we generate what they would log and what the scale
 * would show, with the kinds of mess real data has.
 */
import type { TdeeBodyStats, TdeeFoodEntry, TdeeWeightEntry } from '@/utils/tdee';

export function rng(seed: number) {
  let s = seed >>> 0;
  const next = () => {
    // mulberry32
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const normal = (mean = 0, sd = 1) => {
    const u = Math.max(next(), 1e-12);
    const v = next();
    return mean + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };
  return { next, normal, pick: <T,>(xs: T[]) => xs[Math.floor(next() * xs.length)] };
}

export interface SimOptions {
  days?: number;
  /** probability a day is not logged at all */
  missRate?: number;
  /** probability a day is only partly logged (~35% of food) */
  partialRate?: number;
  /** probability of a weigh-in on a given day */
  weighInRate?: number;
  /** sd of day-to-day intake (kcal) */
  intakeSd?: number;
  /** sd of water-weight fluctuation (kg) */
  waterSd?: number;
  /** true maintenance drifts by this much over the period (kcal) */
  tdeeDrift?: number;
  /** systematic under-logging (0.1 = logs 10% less than eaten) */
  underLog?: number;
  /** how far real maintenance is from the formula (kcal, 1 SD) */
  formulaErrSd?: number;
}

export interface SimUser {
  trueTdee: number; // average true maintenance over the period
  trueTdeeEnd: number;
  foods: TdeeFoodEntry[];
  weights: TdeeWeightEntry[];
  stats: TdeeBodyStats;
  now: number;
}

const DAY = 86400000;

export function simulateUser(seed: number, o: SimOptions = {}): SimUser {
  const r = rng(seed);
  const days = o.days ?? 28;
  const missRate = o.missRate ?? 0.12;
  const partialRate = o.partialRate ?? 0.06;
  const weighInRate = o.weighInRate ?? 0.7;
  const intakeSd = o.intakeSd ?? 400;
  const waterSd = o.waterSd ?? 0.6;
  const drift = o.tdeeDrift ?? 0;
  const underLog = o.underLog ?? 0;

  const female = r.next() < 0.5;
  const height = female ? r.normal(166, 7) : r.normal(180, 7);
  const startWeight = female ? r.normal(68, 10) : r.normal(84, 12);
  const age = Math.round(20 + r.next() * 40);
  const activityLevel = r.pick(['Sedentary', 'Light', 'Moderate', 'Very Active'] as const);
  const factor = { Sedentary: 1.2, Light: 1.375, Moderate: 1.55, 'Very Active': 1.725 }[activityLevel];
  const bmr = 10 * startWeight + 6.25 * height - 5 * age + (female ? -161 : 5);
  // Real people differ from the formula: ~±300 kcal
  const tdee0 = bmr * factor + r.normal(0, o.formulaErrSd ?? 300);
  const goal = r.pick([-600, -400, -250, 0, 0, 250, 400]);

  const now = new Date(2026, 5, 30, 9, 0, 0).getTime();
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const day0 = start.getTime() - days * DAY;

  const foods: TdeeFoodEntry[] = [];
  const weights: TdeeWeightEntry[] = [];
  let tissue = startWeight; // weight without water noise
  let water = 0;
  let tdeeSum = 0;

  for (let d = 0; d <= days; d++) {
    const tdee = tdee0 + (drift * d) / days;
    const dayStart = day0 + d * DAY;

    // Morning weigh-in reflects everything up to yesterday
    // Water: AR(1), plus yesterday's food volume/salt effect
    water = 0.6 * water + r.normal(0, waterSd * Math.sqrt(1 - 0.36));
    if (r.next() < weighInRate) {
      const shown = tissue + water + r.normal(0, 0.1); // scale noise
      weights.push({ weight: shown.toFixed(1), timestamp: dayStart + 7 * 3600000 });
    }
    if (d === days) break; // today: weigh-in only

    tdeeSum += tdee;
    const eaten = Math.max(600, tdee + goal + r.normal(0, intakeSd));
    tissue += (eaten - tdee) / 7700;

    const u = r.next();
    if (u < missRate) continue; // nothing logged
    const loggedShare = u < missRate + partialRate ? 0.35 : 1;
    const logged = eaten * loggedShare * (1 - underLog);
    // split across a few meals
    const parts = [0.25, 0.35, 0.3, 0.1];
    parts.forEach((p, i) => foods.push({ calories: logged * p, timestamp: dayStart + (8 + i * 4) * 3600000 }));
  }

  return {
    trueTdee: tdeeSum / days,
    trueTdeeEnd: tdee0 + drift,
    foods,
    weights,
    stats: {
      heightCm: height.toFixed(0),
      weightKg: startWeight.toFixed(1),
      age: String(age),
      gender: female ? 'Female' : 'Male',
      activityLevel,
    },
    now,
  };
}

export function summarizeErrors(errors: number[]) {
  const abs = errors.map(Math.abs).sort((a, b) => a - b);
  const q = (p: number) => abs[Math.min(abs.length - 1, Math.floor(p * abs.length))];
  return {
    mae: Math.round(abs.reduce((a, b) => a + b, 0) / abs.length),
    median: Math.round(q(0.5)),
    p90: Math.round(q(0.9)),
    bias: Math.round(errors.reduce((a, b) => a + b, 0) / errors.length),
  };
}
