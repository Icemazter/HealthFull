import { usePersistedState } from '@/hooks/use-persisted-state';
import {
  CHECKIN_HISTORY_KEY,
  CHECKIN_SNOOZE_KEY,
  CheckinRecord,
  DEFAULT_RATE,
  PlanGoal,
  proposeCheckin,
  Targets,
  WEIGHT_PLAN_KEY,
  WeightPlan,
} from '@/utils/checkin';
import { TdeeBodyStats, TdeeFoodEntry, TdeeWeightEntry } from '@/utils/tdee';
import { useCallback, useMemo } from 'react';

const DAY = 86400000;

/** Seed the plan from the training goal in body stats until the user picks one. */
export function defaultPlan(stats?: { goal?: string } | null): WeightPlan {
  const goal: PlanGoal = stats?.goal === 'Lose Fat' ? 'lose' : stats?.goal === 'Gain Muscle' ? 'gain' : 'maintain';
  return { goal, ratePct: DEFAULT_RATE[goal], targetWeightKg: null };
}

export function useWeeklyCheckin(input: {
  foods: TdeeFoodEntry[];
  weights: TdeeWeightEntry[];
  stats?: (TdeeBodyStats & { goal?: string }) | null;
  goals: Partial<Record<keyof Targets, string | number>> | null | undefined;
  /** Bump to re-evaluate "due" (e.g. when the app returns to the foreground) */
  refreshKey?: number;
}) {
  const [savedPlan, setPlan] = usePersistedState<WeightPlan | null>(WEIGHT_PLAN_KEY, null);
  const [history, setHistory] = usePersistedState<CheckinRecord[]>(CHECKIN_HISTORY_KEY, []);
  const [snoozedUntil, setSnoozedUntil] = usePersistedState<number>(CHECKIN_SNOOZE_KEY, 0);
  const plan = savedPlan ?? defaultPlan(input.stats);

  const now = Date.now();
  const proposal = useMemo(
    () => proposeCheckin({ foods: input.foods, weights: input.weights, stats: input.stats, plan, currentGoals: input.goals, history, now }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [input.foods, input.weights, input.stats, plan.goal, plan.ratePct, plan.targetWeightKg, input.goals, history, input.refreshKey],
  );

  /** Due, not snoozed, and there is something to recommend */
  const ready = proposal.due && proposal.canRecommend && now >= (snoozedUntil || 0);

  const record = useCallback(
    (targets: Targets) => {
      const entry: CheckinRecord = {
        at: Date.now(),
        weightKg: proposal.weightKg !== null ? Math.round(proposal.weightKg * 10) / 10 : null,
        trendKgPerWeek: proposal.estimate.trendKgPerWeek ?? null,
        tdee: proposal.estimate.tdee ?? 0,
        plan: proposal.plan,
        previous: proposal.previous,
        targets,
      };
      setHistory((prev) => [entry, ...(prev || [])].slice(0, 104));
      setSnoozedUntil(0);
      // Once the target is reached the plan becomes maintenance for good
      if (proposal.reachedTarget) setPlan(proposal.plan);
    },
    [proposal, setHistory, setSnoozedUntil, setPlan],
  );

  const snooze = useCallback(() => setSnoozedUntil(Date.now() + DAY), [setSnoozedUntil]);

  return { plan, setPlan, history, proposal, ready, record, snooze, lastCheckin: history[0] ?? null };
}
