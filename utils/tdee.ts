/**
 * Adaptive TDEE (maintenance calories) estimate from what the user actually
 * logged and how their weight actually moved:
 *
 *   TDEE ≈ average daily intake − (weight trend in kg/day × 7700 kcal/kg)
 *
 * The weight trend is a least-squares slope over all weigh-ins in the window,
 * so single noisy weigh-ins (water, salt, time of day) matter much less than a
 * first-vs-last comparison would.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const KCAL_PER_KG = 7700;

export const TDEE_WINDOW_DAYS = 28;
export const TDEE_MIN_LOGGED_DAYS = 10;
export const TDEE_MIN_WEIGH_INS = 4;
export const TDEE_MIN_WEIGHT_SPAN_DAYS = 10;
/** Days under this many kcal are treated as "forgot to log", not as fasting. */
export const TDEE_MIN_DAY_KCAL = 800;

export interface TdeeFoodEntry {
  calories: number;
  timestamp: number;
}

export interface TdeeWeightEntry {
  weight: string | number;
  timestamp: number;
}

export interface TdeeEstimate {
  /** null until there is enough data */
  tdee: number | null;
  avgIntake: number | null;
  /** kg per week, negative = losing */
  trendKgPerWeek: number | null;
  loggedDays: number;
  weighIns: number;
  weightSpanDays: number;
  windowDays: number;
  confidence: 'none' | 'low' | 'medium' | 'high';
  /** Human-readable list of what is still missing */
  missing: string[];
}

export const parseWeight = (w: string | number): number => {
  const n = typeof w === 'number' ? w : parseFloat(String(w).replace(',', '.'));
  return Number.isFinite(n) && n > 20 && n < 400 ? n : NaN;
};

const localDayKey = (ts: number) => {
  const d = new Date(ts);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
};

export function estimateTdee(
  foods: TdeeFoodEntry[],
  weights: TdeeWeightEntry[],
  now: number = Date.now(),
  windowDays: number = TDEE_WINDOW_DAYS,
): TdeeEstimate {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  // Exclude today: it is usually only partly logged
  const windowEnd = start.getTime();
  const windowStart = windowEnd - windowDays * DAY_MS;

  // Daily intake totals
  const byDay = new Map<string, number>();
  for (const f of foods) {
    if (!f || f.timestamp < windowStart || f.timestamp >= windowEnd) continue;
    const kcal = Number(f.calories) || 0;
    const key = localDayKey(f.timestamp);
    byDay.set(key, (byDay.get(key) ?? 0) + kcal);
  }
  const fullDays = [...byDay.values()].filter((k) => k >= TDEE_MIN_DAY_KCAL);
  const loggedDays = fullDays.length;
  const avgIntake = loggedDays > 0 ? fullDays.reduce((a, b) => a + b, 0) / loggedDays : null;

  // Weight trend (least squares), weigh-ins may include today
  const pts = weights
    .filter((w) => w && w.timestamp >= windowStart && w.timestamp <= now)
    .map((w) => ({ x: (w.timestamp - windowStart) / DAY_MS, y: parseWeight(w.weight) }))
    .filter((p) => Number.isFinite(p.y));
  const weighIns = pts.length;
  const xs = pts.map((p) => p.x);
  const weightSpanDays = weighIns > 1 ? Math.round(Math.max(...xs) - Math.min(...xs)) : 0;

  let slopePerDay: number | null = null;
  if (weighIns >= 2 && weightSpanDays > 0) {
    const mx = xs.reduce((a, b) => a + b, 0) / weighIns;
    const my = pts.reduce((a, p) => a + p.y, 0) / weighIns;
    let num = 0;
    let den = 0;
    for (const p of pts) {
      num += (p.x - mx) * (p.y - my);
      den += (p.x - mx) ** 2;
    }
    slopePerDay = den > 0 ? num / den : null;
  }

  const missing: string[] = [];
  if (loggedDays < TDEE_MIN_LOGGED_DAYS) {
    missing.push(`${TDEE_MIN_LOGGED_DAYS - loggedDays} more fully logged day${TDEE_MIN_LOGGED_DAYS - loggedDays === 1 ? '' : 's'}`);
  }
  if (weighIns < TDEE_MIN_WEIGH_INS) {
    missing.push(`${TDEE_MIN_WEIGH_INS - weighIns} more weigh-in${TDEE_MIN_WEIGH_INS - weighIns === 1 ? '' : 's'}`);
  }
  if (weightSpanDays < TDEE_MIN_WEIGHT_SPAN_DAYS) {
    missing.push(`weigh-ins spread over at least ${TDEE_MIN_WEIGHT_SPAN_DAYS} days`);
  }

  const enough = missing.length === 0 && avgIntake !== null && slopePerDay !== null;
  const tdee = enough ? Math.round((avgIntake! - slopePerDay! * KCAL_PER_KG) / 10) * 10 : null;

  let confidence: TdeeEstimate['confidence'] = 'none';
  if (enough) {
    if (loggedDays >= 21 && weighIns >= 12) confidence = 'high';
    else if (loggedDays >= 14 && weighIns >= 7) confidence = 'medium';
    else confidence = 'low';
  }

  return {
    tdee,
    avgIntake: avgIntake !== null ? Math.round(avgIntake) : null,
    trendKgPerWeek: slopePerDay !== null ? slopePerDay * 7 : null,
    loggedDays,
    weighIns,
    weightSpanDays,
    windowDays,
    confidence,
    missing,
  };
}

/** Expected weekly change (kg) when eating `goalKcal` at maintenance `tdee`. */
export const projectedKgPerWeek = (goalKcal: number, tdee: number) =>
  ((goalKcal - tdee) * 7) / KCAL_PER_KG;
