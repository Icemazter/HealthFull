/**
 * Today's status in one small, serialisable object: what's left, the logging
 * streak, whether a weigh-in is due, and the single most useful nudge right now.
 *
 * Pure and UI-free so the same function can feed the home screen today and a
 * home-screen widget or scheduled reminder later.
 */
import { parseWeight } from './tdee';

export interface StatusFoodEntry {
  calories: number;
  protein?: number;
  timestamp: number;
}

export interface StatusWeightEntry {
  weight: string | number;
  timestamp: number;
}

export interface StatusGoals {
  calories: number;
  protein: number;
}

export type NudgeAction = 'weigh' | 'log' | 'protein' | 'none';

export interface Nudge {
  id: string;
  /** Short, widget-sized line */
  title: string;
  /** One supporting sentence */
  body: string;
  action: NudgeAction;
  tone: 'remind' | 'encourage' | 'celebrate';
}

export interface DailyStatus {
  dayKey: string;
  kcal: { eaten: number; goal: number; left: number; pct: number };
  protein: { eaten: number; goal: number; left: number; pct: number };
  entriesToday: number;
  /** Consecutive days with something logged. Still counts yesterday's run until today ends. */
  streak: number;
  streakAtRisk: boolean;
  weighedToday: boolean;
  daysSinceWeighIn: number | null;
  lastWeightKg: number | null;
  nudge: Nudge;
}

const DAY_MS = 864e5;

export const dayKey = (t: number | Date) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const startOfDay = (t: number) => {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};

/** Whole calendar days between two times (DST-safe). */
const calendarDaysBetween = (from: number, to: number) => Math.round((startOfDay(to) - startOfDay(from)) / DAY_MS);

const shiftDays = (t: number, days: number) => {
  const d = new Date(t);
  d.setDate(d.getDate() + days);
  return d.getTime();
};

export function loggingStreak(entries: StatusFoodEntry[], now: number): { streak: number; loggedToday: boolean } {
  const days = new Set(entries.map((e) => dayKey(e.timestamp)));
  const loggedToday = days.has(dayKey(now));
  let cursor = loggedToday ? now : shiftDays(now, -1);
  let streak = 0;
  while (days.has(dayKey(cursor))) {
    streak++;
    cursor = shiftDays(cursor, -1);
  }
  return { streak, loggedToday };
}

const pct = (v: number, goal: number) => (goal > 0 ? v / goal : 0);

export function computeDailyStatus(
  entries: StatusFoodEntry[],
  weights: StatusWeightEntry[],
  goals: StatusGoals,
  now: number = Date.now(),
): DailyStatus {
  const today = dayKey(now);
  const todays = entries.filter((e) => dayKey(e.timestamp) === today);
  const kcalEaten = Math.round(todays.reduce((s, e) => s + (Number(e.calories) || 0), 0));
  const proteinEaten = Math.round(todays.reduce((s, e) => s + (Number(e.protein) || 0), 0));
  const kcalGoal = Math.round(Number(goals.calories) || 0);
  const proteinGoal = Math.round(Number(goals.protein) || 0);

  const { streak, loggedToday } = loggingStreak(entries, now);

  const validWeights = weights
    .filter((w) => parseWeight(w.weight) > 0 && w.timestamp <= now)
    .sort((a, b) => b.timestamp - a.timestamp);
  const last = validWeights[0];
  const daysSinceWeighIn = last ? calendarDaysBetween(last.timestamp, now) : null;

  const status: Omit<DailyStatus, 'nudge'> = {
    dayKey: today,
    kcal: { eaten: kcalEaten, goal: kcalGoal, left: kcalGoal - kcalEaten, pct: pct(kcalEaten, kcalGoal) },
    protein: { eaten: proteinEaten, goal: proteinGoal, left: proteinGoal - proteinEaten, pct: pct(proteinEaten, proteinGoal) },
    entriesToday: todays.length,
    streak,
    streakAtRisk: !loggedToday && streak > 0,
    weighedToday: daysSinceWeighIn === 0,
    daysSinceWeighIn,
    lastWeightKg: last ? parseWeight(last.weight) : null,
  };
  return { ...status, nudge: pickNudge(status, new Date(now).getHours()) };
}

/** The one thing most worth doing now. Order matters: earlier rules win. */
export function pickNudge(s: Omit<DailyStatus, 'nudge'>, hour: number): Nudge {
  const days = (n: number) => `${n} day${n === 1 ? '' : 's'}`;

  // Morning weigh-ins are what make the maintenance estimate accurate
  if (!s.weighedToday && hour >= 5 && hour < 12 && s.entriesToday <= 1) {
    const gap = s.daysSinceWeighIn;
    return {
      id: 'weigh-morning',
      title: 'Morning weigh-in',
      body:
        gap === null
          ? 'Weigh yourself after the bathroom, before eating. A few a week is enough to estimate your real maintenance.'
          : gap >= 3
            ? `Last weigh-in was ${days(gap)} ago. Daily scale noise averages out; gaps don't.`
            : 'Same time, same conditions. The trend matters, not today’s number.',
      action: 'weigh',
      tone: 'remind',
    };
  }

  if (s.entriesToday === 0) {
    if (s.streakAtRisk && hour >= 18) {
      return {
        id: 'streak-risk',
        title: `Keep your ${s.streak}-day streak`,
        body: 'Log what you ate today, even roughly. A rough log beats a blank day.',
        action: 'log',
        tone: 'remind',
      };
    }
    if (hour >= 10) {
      return {
        id: 'log-first',
        title: s.streak > 0 ? `Day ${s.streak + 1}: log your first meal` : 'Log your first meal',
        body: 'Logging as you go is faster and more accurate than catching up tonight.',
        action: 'log',
        tone: 'remind',
      };
    }
  }

  const kcalPct = s.kcal.pct;
  const proteinLeft = s.protein.left;
  if (s.protein.goal > 0 && hour >= 15 && proteinLeft > 0.3 * s.protein.goal && kcalPct < 1) {
    return {
      id: 'protein',
      title: `${proteinLeft} g protein to go`,
      body:
        s.kcal.left > 0
          ? `With ${s.kcal.left} kcal left, pick something protein-dense: skyr, chicken, tuna, cottage cheese.`
          : 'Pick something lean and protein-dense.',
      action: 'protein',
      tone: 'encourage',
    };
  }

  if (s.kcal.goal > 0 && kcalPct > 1.1) {
    return {
      id: 'over',
      title: `${-s.kcal.left} kcal over today`,
      body: 'One day barely moves the trend. Logging it honestly is what keeps the estimate right.',
      action: 'none',
      tone: 'encourage',
    };
  }

  if (s.kcal.goal > 0 && kcalPct >= 0.9 && (s.protein.goal === 0 || s.protein.pct >= 0.9)) {
    return {
      id: 'on-target',
      title: 'On target today',
      body: s.streak > 1 ? `${days(s.streak)} logged in a row. This is how it works.` : 'Nice. Calories and protein both in range.',
      action: 'none',
      tone: 'celebrate',
    };
  }

  if (s.daysSinceWeighIn !== null && s.daysSinceWeighIn >= 4 && !s.weighedToday) {
    return {
      id: 'weigh-gap',
      title: `No weigh-in for ${days(s.daysSinceWeighIn)}`,
      body: 'Tomorrow morning, before breakfast. It keeps your maintenance estimate honest.',
      action: 'weigh',
      tone: 'remind',
    };
  }

  return {
    id: 'left',
    title: s.kcal.goal > 0 ? `${Math.max(0, s.kcal.left)} kcal left` : 'Keep logging',
    body:
      s.streak > 1
        ? `${days(s.streak)} streak. Keep logging as you eat.`
        : 'Log as you eat; the estimate learns from every complete day.',
    action: 'log',
    tone: 'encourage',
  };
}
