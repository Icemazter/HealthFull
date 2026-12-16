/**
 * Adaptive expenditure (TDEE / maintenance calories) estimate.
 *
 * Energy balance: over a period, average intake − maintenance = stored energy,
 * and stored energy shows up as a weight trend (≈7700 kcal per kg). So
 *
 *   maintenance ≈ average intake − (weight trend in kg/day × 7700)
 *
 * Two things make this noisy: daily weight swings (water, salt, glycogen,
 * food in the gut) and imperfect logging. To stay accurate we:
 *   - fit a least-squares trend through every weigh-in instead of comparing
 *     two days,
 *   - average intake only over days that look fully logged (days far below
 *     the user's normal intake are treated as "forgot to log"),
 *   - compute how uncertain the data estimate is, and blend it with the
 *     formula estimate from body stats (Mifflin-St Jeor × activity) by
 *     inverse variance. Early on the formula dominates; after a few weeks of
 *     consistent data the user's own numbers do.
 *
 * Validated against simulated users in __tests__/tdee.test.ts.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
export const KCAL_PER_KG = 7700;

export const TDEE_WINDOW_DAYS = 56;
/**
 * Recent days count more: a day this many days ago has half the weight of
 * today. Long enough to average out water-weight noise, short enough to follow
 * real changes in expenditure (e.g. as you lose weight or change activity).
 */
export const TDEE_HALF_LIFE_DAYS = 28;/** Below this a day is never counted as fully logged. */
export const TDEE_MIN_DAY_KCAL = 800;
/** Days under this share of the user's median logged day count as incomplete. */
export const TDEE_PARTIAL_DAY_RATIO = 0.6;
/** Minimum data before the user's own data is used at all. */
export const TDEE_MIN_LOGGED_DAYS = 7;
export const TDEE_MIN_WEIGH_INS = 4;
export const TDEE_MIN_WEIGHT_SPAN_DAYS = 7;
/** Typical error of the formula estimate for an individual (kcal, 1 SD). */
export const FORMULA_SD_KCAL = 400;
/** Floor on day-to-day weight noise (kg, 1 SD) so few weigh-ins aren't over-trusted. */
const MIN_WEIGHT_NOISE_KG = 0.45;
/** Floor on day-to-day intake variation (kcal, 1 SD). */
const MIN_INTAKE_SD = 250;
/**
 * Day-to-day water weight is autocorrelated, so residuals are not
 * independent; inflate the slope variance accordingly.
 */
const WEIGHT_AUTOCORR_INFLATION = 2;

export interface TdeeFoodEntry {
  calories: number;
  timestamp: number;
}

export interface TdeeWeightEntry {
  weight: string | number;
  timestamp: number;
}

export type ActivityLevel = 'Sedentary' | 'Light' | 'Moderate' | 'Very Active' | 'Extremely Active';

export interface TdeeBodyStats {
  heightCm: string | number;
  weightKg: string | number;
  age: string | number;
  gender: 'Male' | 'Female';
  activityLevel: ActivityLevel;
}

export interface TdeeEstimate {
  /** Best estimate (kcal/day), null if neither data nor body stats are available */
  tdee: number | null;
  /** ± range (1 SD, kcal) */
  plusMinus: number | null;
  /** Where the number comes from */
  basis: 'none' | 'formula' | 'blend' | 'data';
  /** Share of the estimate that comes from the user's own data (0-1) */
  dataWeight: number;
  formulaTdee: number | null;
  dataTdee: number | null;
  avgIntake: number | null;
  /** kg per week, negative = losing */
  trendKgPerWeek: number | null;
  loggedDays: number;
  weighIns: number;
  weightSpanDays: number;
  windowDays: number;
  confidence: 'none' | 'low' | 'medium' | 'high';
  /** What would make the estimate (more) data-driven */
  missing: string[];
}

const ACTIVITY_FACTORS: Record<ActivityLevel, number> = {
  Sedentary: 1.2,
  Light: 1.375,
  Moderate: 1.55,
  'Very Active': 1.725,
  'Extremely Active': 1.9,
};

export const parseWeight = (w: string | number): number => {
  const n = typeof w === 'number' ? w : parseFloat(String(w).replace(',', '.'));
  return Number.isFinite(n) && n > 20 && n < 400 ? n : NaN;
};

const num = (v: string | number) => parseFloat(String(v).replace(',', '.'));

/** Mifflin-St Jeor BMR × activity factor. */
export function formulaTdee(stats: TdeeBodyStats | null | undefined, weightKgOverride?: number): number | null {
  if (!stats) return null;
  const h = num(stats.heightCm);
  const w = weightKgOverride ?? num(stats.weightKg);
  const a = num(stats.age);
  if (!(h > 100 && w > 30 && a > 10)) return null;
  const bmr = 10 * w + 6.25 * h - 5 * a + (stats.gender === 'Female' ? -161 : 5);
  return bmr * (ACTIVITY_FACTORS[stats.activityLevel] ?? 1.55);
}

const localDayKey = (ts: number) => {
  const d = new Date(ts);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
};

const median = (xs: number[]) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** Days in the window whose logged total looks complete, with their age in days. */
export function completeDayTotals(
  foods: TdeeFoodEntry[],
  windowStart: number,
  windowEnd: number,
): { kcal: number; age: number }[] {
  const byDay = new Map<string, { kcal: number; age: number }>();
  for (const f of foods) {
    if (!f || f.timestamp < windowStart || f.timestamp >= windowEnd) continue;
    const key = localDayKey(f.timestamp);
    const cur = byDay.get(key) ?? { kcal: 0, age: (windowEnd - f.timestamp) / DAY_MS };
    cur.kcal += Number(f.calories) || 0;
    byDay.set(key, cur);
  }
  const days = [...byDay.values()];
  const threshold = Math.max(TDEE_MIN_DAY_KCAL, TDEE_PARTIAL_DAY_RATIO * median(days.map((d) => d.kcal)));
  return days.filter((d) => d.kcal >= threshold);
}

const recencyWeight = (ageDays: number) => Math.pow(0.5, Math.max(0, ageDays) / TDEE_HALF_LIFE_DAYS);

interface Fit {
  slope: number; // kg/day
  slopeVar: number;
  lastFitted: number;
}

/** Recency-weighted least-squares line through the weigh-ins. x = days, y = kg. */
function fitTrend(pts: { x: number; y: number; w: number }[]): Fit | null {
  const n = pts.length;
  if (n < 2) return null;
  const sw = pts.reduce((a, p) => a + p.w, 0);
  const sw2 = pts.reduce((a, p) => a + p.w * p.w, 0);
  const neff = (sw * sw) / sw2;
  const mx = pts.reduce((a, p) => a + p.w * p.x, 0) / sw;
  const my = pts.reduce((a, p) => a + p.w * p.y, 0) / sw;
  let sxx = 0;
  let sxy = 0;
  let sxx2 = 0;
  for (const p of pts) {
    sxx += p.w * (p.x - mx) ** 2;
    sxy += p.w * (p.x - mx) * (p.y - my);
    sxx2 += p.w * p.w * (p.x - mx) ** 2;
  }
  if (sxx <= 0) return null;
  const slope = sxy / sxx;
  const intercept = my - slope * mx;
  let rss = 0;
  for (const p of pts) rss += p.w * (p.y - (intercept + slope * p.x)) ** 2;
  const resVar = Math.max(neff > 2 ? (rss / sw) * (neff / (neff - 2)) : 0, MIN_WEIGHT_NOISE_KG ** 2);
  const lastX = Math.max(...pts.map((p) => p.x));
  return {
    slope,
    slopeVar: ((resVar * sxx2) / (sxx * sxx)) * WEIGHT_AUTOCORR_INFLATION,
    lastFitted: intercept + slope * lastX,
  };
}

export function estimateTdee(
  foods: TdeeFoodEntry[],
  weights: TdeeWeightEntry[],
  stats?: TdeeBodyStats | null,
  now: number = Date.now(),
  windowDays: number = TDEE_WINDOW_DAYS,
): TdeeEstimate {
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  // Exclude today from intake: it is usually only partly logged
  const windowEnd = today.getTime();
  const windowStart = windowEnd - windowDays * DAY_MS;

  const days = completeDayTotals(foods, windowStart, windowEnd);
  const loggedDays = days.length;
  let avgIntake: number | null = null;
  let intakeVar = Infinity;
  if (loggedDays) {
    const ws = days.map((d) => recencyWeight(d.age));
    const sw = ws.reduce((a, b) => a + b, 0);
    const sw2 = ws.reduce((a, b) => a + b * b, 0);
    avgIntake = days.reduce((a, d, i) => a + ws[i] * d.kcal, 0) / sw;
    const sd = loggedDays > 1
      ? Math.max(MIN_INTAKE_SD, Math.sqrt(days.reduce((a, d, i) => a + ws[i] * (d.kcal - avgIntake!) ** 2, 0) / sw))
      : MIN_INTAKE_SD;
    intakeVar = (sd * sd * sw2) / (sw * sw);
  }

  const pts = weights
    .filter((w) => w && w.timestamp >= windowStart && w.timestamp <= now)
    .map((w) => ({
      x: (w.timestamp - windowStart) / DAY_MS,
      y: parseWeight(w.weight),
      w: recencyWeight((now - w.timestamp) / DAY_MS),
    }))
    .filter((p) => Number.isFinite(p.y));
  const weighIns = pts.length;
  const weightSpanDays = weighIns > 1 ? Math.round(Math.max(...pts.map((p) => p.x)) - Math.min(...pts.map((p) => p.x))) : 0;
  const fit = fitTrend(pts);

  // Formula prior uses the current trend weight when we have one
  const latestWeight = fit?.lastFitted ?? (weighIns ? pts[pts.length - 1].y : undefined);
  const prior = formulaTdee(stats, stats && latestWeight ? latestWeight : undefined);

  const missing: string[] = [];
  const needDays = TDEE_MIN_LOGGED_DAYS - loggedDays;
  const needWeighIns = TDEE_MIN_WEIGH_INS - weighIns;
  if (needDays > 0) missing.push(`${needDays} more fully logged day${needDays === 1 ? '' : 's'}`);
  if (needWeighIns > 0) missing.push(`${needWeighIns} more weigh-in${needWeighIns === 1 ? '' : 's'}`);
  if (weightSpanDays < TDEE_MIN_WEIGHT_SPAN_DAYS) missing.push(`weigh-ins spread over at least ${TDEE_MIN_WEIGHT_SPAN_DAYS} days`);

  const hasData = missing.length === 0 && avgIntake !== null && fit !== null;

  let dataTdee: number | null = null;
  let dataVar = Infinity;
  if (hasData) {
    dataTdee = avgIntake! - fit!.slope * KCAL_PER_KG;
    dataVar = intakeVar + fit!.slopeVar * KCAL_PER_KG ** 2;
  }

  let tdee: number | null = null;
  let sd: number | null = null;
  let basis: TdeeEstimate['basis'] = 'none';
  let dataWeight = 0;
  if (dataTdee !== null && prior !== null) {
    const priorVar = FORMULA_SD_KCAL ** 2;
    dataWeight = (1 / dataVar) / (1 / dataVar + 1 / priorVar);
    tdee = dataWeight * dataTdee + (1 - dataWeight) * prior;
    sd = Math.sqrt(1 / (1 / dataVar + 1 / priorVar));
    basis = 'blend';
  } else if (dataTdee !== null) {
    tdee = dataTdee;
    sd = Math.sqrt(dataVar);
    dataWeight = 1;
    basis = 'data';
  } else if (prior !== null) {
    tdee = prior;
    sd = FORMULA_SD_KCAL;
    basis = 'formula';
  }

  let confidence: TdeeEstimate['confidence'] = 'none';
  if (sd !== null) confidence = sd <= 120 ? 'high' : sd <= 200 ? 'medium' : 'low';

  const round10 = (x: number | null) => (x === null ? null : Math.round(x / 10) * 10);

  return {
    tdee: round10(tdee),
    plusMinus: round10(sd),
    basis,
    dataWeight,
    formulaTdee: round10(prior),
    dataTdee: round10(dataTdee),
    avgIntake: avgIntake !== null ? Math.round(avgIntake) : null,
    trendKgPerWeek: fit ? fit.slope * 7 : null,
    loggedDays,
    weighIns,
    weightSpanDays,
    windowDays,
    confidence,
    missing,
  };
}

/** Expected weekly change (kg) when eating `goalKcal` at maintenance `tdee`. */
export const projectedKgPerWeek = (goalKcal: number, tdee: number) => ((goalKcal - tdee) * 7) / KCAL_PER_KG;
