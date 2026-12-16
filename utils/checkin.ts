/**
 * Weekly check-in: once a week, compare what happened (intake, weight trend)
 * with the plan, and set calorie and macro targets from the measured
 * maintenance. The targets follow the expenditure estimate, so a slower or
 * faster week corrects itself in the next one.
 */
import {
  completeDayTotals,
  estimateTdee,
  KCAL_PER_KG,
  parseWeight,
  TdeeBodyStats,
  TdeeEstimate,
  TdeeFoodEntry,
  TdeeWeightEntry,
} from './tdee';

export const WEIGHT_PLAN_KEY = 'weight_plan';
export const CHECKIN_HISTORY_KEY = 'checkin_history';
export const CHECKIN_SNOOZE_KEY = 'checkin_snoozed_until';

export type PlanGoal = 'lose' | 'maintain' | 'gain';

export interface WeightPlan {
  goal: PlanGoal;
  /** % of body weight per week (0 for maintain) */
  ratePct: number;
  targetWeightKg?: number | null;
}

export const RATE_OPTIONS: Record<PlanGoal, number[]> = {
  lose: [0.25, 0.5, 0.75, 1],
  maintain: [0],
  gain: [0.1, 0.25, 0.5],
};
export const DEFAULT_RATE: Record<PlanGoal, number> = { lose: 0.5, maintain: 0, gain: 0.25 };

/** Protein per kg of body weight, by goal */
export const PROTEIN_PER_KG: Record<PlanGoal, number> = { lose: 2.2, maintain: 1.8, gain: 2.0 };

export interface Targets {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
}

export interface CheckinRecord {
  at: number;
  weightKg: number | null;
  trendKgPerWeek: number | null;
  tdee: number;
  plan: WeightPlan;
  previous: Targets;
  targets: Targets;
}

export interface WeekSummary {
  /** Complete logged days among the last 7 (today excluded) */
  loggedDays: number;
  avgIntake: number | null;
  /** Average of this week's weigh-ins minus last week's */
  weightChangeKg: number | null;
}

export interface CheckinProposal {
  due: boolean;
  /** Days until the next check-in is due (0 when due) */
  daysUntilDue: number;
  canRecommend: boolean;
  /** Why no recommendation can be made, if not */
  blocker?: string;
  weightKg: number | null;
  week: WeekSummary;
  estimate: TdeeEstimate;
  /** The plan actually used: maintain once the target weight is reached */
  plan: WeightPlan;
  reachedTarget: boolean;
  plannedKgPerWeek: number;
  previous: Targets;
  targets: Targets | null;
  /** New calories minus current goal */
  changeKcal: number | null;
  /** A safety limit changed the calorie target */
  limitedBy: 'floor' | 'max-deficit' | 'max-surplus' | null;
}

const DAY = 86400000;
const round10 = (n: number) => Math.round(n / 10) * 10;
const startOfDay = (t: number) => {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};
const daysBetween = (from: number, to: number) => Math.round((startOfDay(to) - startOfDay(from)) / DAY);

/** Average of the weigh-ins in the last 7 days, else the latest one, else the body stats. */
export function currentWeight(weights: TdeeWeightEntry[], stats: TdeeBodyStats | null | undefined, now: number): number | null {
  const valid = weights
    .map((w) => ({ kg: parseWeight(w.weight), t: w.timestamp }))
    .filter((w) => Number.isFinite(w.kg) && w.t <= now)
    .sort((a, b) => b.t - a.t);
  const recent = valid.filter((w) => now - w.t < 7 * DAY);
  if (recent.length) return recent.reduce((s, w) => s + w.kg, 0) / recent.length;
  if (valid.length) return valid[0].kg;
  const s = stats ? parseWeight(stats.weightKg) : NaN;
  return Number.isFinite(s) ? s : null;
}

export function weekSummary(foods: TdeeFoodEntry[], weights: TdeeWeightEntry[], now: number): WeekSummary {
  const today = startOfDay(now);
  const days = completeDayTotals(foods, today - 7 * DAY, today);
  const kg = (from: number, to: number) => {
    const xs = weights
      .filter((w) => w.timestamp >= from && w.timestamp < to)
      .map((w) => parseWeight(w.weight))
      .filter(Number.isFinite);
    return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
  };
  const thisWeek = kg(today - 6 * DAY, now + 1);
  const lastWeek = kg(today - 13 * DAY, today - 6 * DAY);
  return {
    loggedDays: days.length,
    avgIntake: days.length ? days.reduce((s, d) => s + d.kcal, 0) / days.length : null,
    weightChangeKg: thisWeek !== null && lastWeek !== null ? thisWeek - lastWeek : null,
  };
}

/** Protein by goal, fat at least 0.8 g/kg (or 25-30% of energy), the rest carbs. */
export function macrosFor(calories: number, weightKg: number, goal: PlanGoal): Targets {
  const protein = Math.min(300, Math.round(PROTEIN_PER_KG[goal] * weightKg));
  const fatShare = goal === 'gain' ? 0.3 : 0.25;
  let fat = Math.round(Math.max(0.8 * weightKg, (calories * fatShare) / 9));
  let carbs = Math.round((calories - protein * 4 - fat * 9) / 4);
  if (carbs < 50) {
    // Tight budget: let fat go down to 0.6 g/kg before carbs go below 50 g
    fat = Math.round(Math.max(0.6 * weightKg, (calories - protein * 4 - 50 * 4) / 9));
    carbs = Math.max(0, Math.round((calories - protein * 4 - fat * 9) / 4));
  }
  const fiber = Math.round(Math.min(Math.max((calories / 1000) * 14, 18), 45));
  return { calories, protein, carbs, fat, fiber };
}

const toTargets = (g: Partial<Record<keyof Targets, string | number>> | null | undefined): Targets => ({
  calories: Number(g?.calories) || 0,
  protein: Number(g?.protein) || 0,
  carbs: Number(g?.carbs) || 0,
  fat: Number(g?.fat) || 0,
  fiber: Number(g?.fiber) || 0,
});

export function proposeCheckin(input: {
  foods: TdeeFoodEntry[];
  weights: TdeeWeightEntry[];
  stats?: TdeeBodyStats | null;
  plan: WeightPlan;
  currentGoals: Partial<Record<keyof Targets, string | number>> | null | undefined;
  history: CheckinRecord[];
  now?: number;
}): CheckinProposal {
  const now = input.now ?? Date.now();
  const previous = toTargets(input.currentGoals);
  const estimate = estimateTdee(input.foods, input.weights, input.stats, now);
  const weightKg = currentWeight(input.weights, input.stats, now);
  const week = weekSummary(input.foods, input.weights, now);

  const last = [...input.history].sort((a, b) => b.at - a.at)[0];
  const since = last ? daysBetween(last.at, now) : Infinity;
  const due = since >= 7;
  const daysUntilDue = due ? 0 : 7 - since;

  // Target weight reached: switch to maintenance
  const t = input.plan.targetWeightKg ?? null;
  const reachedTarget =
    weightKg !== null && t !== null && t > 0 &&
    ((input.plan.goal === 'lose' && weightKg <= t) || (input.plan.goal === 'gain' && weightKg >= t));
  const plan: WeightPlan = reachedTarget ? { ...input.plan, goal: 'maintain', ratePct: 0 } : input.plan;
  const sign = plan.goal === 'lose' ? -1 : plan.goal === 'gain' ? 1 : 0;
  const plannedKgPerWeek = weightKg ? (sign * plan.ratePct * weightKg) / 100 : 0;

  const base = { due, daysUntilDue, weightKg, week, estimate, plan, reachedTarget, plannedKgPerWeek, previous };
  if (estimate.tdee === null || weightKg === null) {
    return {
      ...base,
      canRecommend: false,
      blocker: weightKg === null ? 'Log a weigh-in or add your body stats in Goals.' : 'Add your height, age and sex in Goals, or keep logging for a week.',
      targets: null,
      changeKcal: null,
      limitedBy: null,
    };
  }

  const tdee = estimate.tdee;
  let calories = tdee + (plannedKgPerWeek * KCAL_PER_KG) / 7;
  let limitedBy: CheckinProposal['limitedBy'] = null;
  if (calories < tdee * 0.75) {
    calories = tdee * 0.75;
    limitedBy = 'max-deficit';
  }
  if (calories > tdee * 1.2) {
    calories = tdee * 1.2;
    limitedBy = 'max-surplus';
  }
  const floor = input.stats?.gender === 'Male' ? 1500 : 1200;
  if (calories < floor) {
    calories = floor;
    limitedBy = 'floor';
  }
  const targets = macrosFor(round10(calories), weightKg, plan.goal);
  return {
    ...base,
    canRecommend: true,
    targets,
    changeKcal: previous.calories ? targets.calories - previous.calories : null,
    limitedBy,
  };
}

/** What happens in kg per week at a given intake (for the plan preview). */
export const expectedKgPerWeek = (calories: number, tdee: number) => ((calories - tdee) * 7) / KCAL_PER_KG;
