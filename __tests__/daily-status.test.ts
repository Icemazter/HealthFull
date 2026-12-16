import { computeDailyStatus, loggingStreak } from '@/utils/daily-status';

const at = (day: number, hour: number) => new Date(2026, 2, day, hour).getTime(); // March, spans the DST switch
const goals = { calories: 2000, protein: 150 };
const meal = (day: number, hour: number, calories = 500, protein = 30) => ({ timestamp: at(day, hour), calories, protein });

describe('loggingStreak', () => {
  it('counts consecutive days and keeps yesterday’s run alive until today ends', () => {
    const entries = [meal(27, 12), meal(28, 12), meal(29, 9), meal(29, 19)];
    expect(loggingStreak(entries, at(30, 8))).toEqual({ streak: 3, loggedToday: false });
    expect(loggingStreak([...entries, meal(30, 8)], at(30, 9))).toEqual({ streak: 4, loggedToday: true });
  });

  it('is broken by a missed day and survives the DST change', () => {
    expect(loggingStreak([meal(26, 12), meal(28, 12), meal(29, 12), meal(30, 12)], at(30, 20)).streak).toBe(3);
    expect(loggingStreak([], at(30, 20))).toEqual({ streak: 0, loggedToday: false });
  });
});

describe('computeDailyStatus', () => {
  it('totals today only', () => {
    const s = computeDailyStatus([meal(29, 12, 900, 50), meal(30, 8, 400, 35), meal(30, 13, 600, 40)], [], goals, at(30, 14));
    expect(s.kcal).toMatchObject({ eaten: 1000, goal: 2000, left: 1000 });
    expect(s.protein).toMatchObject({ eaten: 75, left: 75 });
    expect(s.entriesToday).toBe(2);
  });

  it('asks for a morning weigh-in first, mentioning a long gap', () => {
    const s = computeDailyStatus([], [{ weight: '82,4', timestamp: at(25, 7) }], goals, at(30, 7));
    expect(s.nudge.action).toBe('weigh');
    expect(s.nudge.body).toMatch(/5 days ago/);
    expect(s.lastWeightKg).toBeCloseTo(82.4);
  });

  it('does not ask again once weighed today', () => {
    const s = computeDailyStatus([], [{ weight: 82, timestamp: at(30, 7) }], goals, at(30, 8));
    expect(s.weighedToday).toBe(true);
    expect(s.nudge.action).not.toBe('weigh');
  });

  it('warns that the streak is at risk in the evening', () => {
    const s = computeDailyStatus([meal(28, 12), meal(29, 12)], [{ weight: 80, timestamp: at(30, 7) }], goals, at(30, 20));
    expect(s.streakAtRisk).toBe(true);
    expect(s.nudge.title).toBe('Keep your 2-day streak');
  });

  it('nudges protein in the afternoon when far behind', () => {
    const s = computeDailyStatus([meal(30, 12, 1200, 40)], [{ weight: 80, timestamp: at(30, 7) }], goals, at(30, 16));
    expect(s.nudge).toMatchObject({ action: 'protein', title: '110 g protein to go' });
  });

  it('celebrates hitting both targets', () => {
    const s = computeDailyStatus([meal(30, 12, 1900, 145)], [{ weight: 80, timestamp: at(30, 7) }], goals, at(30, 21));
    expect(s.nudge.tone).toBe('celebrate');
  });

  it('stays calm when over', () => {
    const s = computeDailyStatus([meal(30, 12, 2600, 150)], [{ weight: 80, timestamp: at(30, 7) }], goals, at(30, 21));
    expect(s.nudge.title).toBe('600 kcal over today');
  });

  it('ignores invalid and future weigh-ins', () => {
    const s = computeDailyStatus([], [{ weight: 'abc', timestamp: at(29, 7) }, { weight: 80, timestamp: at(31, 7) }], goals, at(30, 7));
    expect(s.daysSinceWeighIn).toBeNull();
  });
});
