/** Hevy workouts, read-only (https://api.hevyapp.com/docs; needs Hevy Pro). */

const HEVY_API_BASE = 'https://api.hevyapp.com/v1';
/** The API rejects larger pages */
const PAGE_SIZE = 10;
const MAX_WORKOUTS = 100;

/** The parts of the API's workout that the app uses */
export interface HevyApiWorkout {
  id: string;
  start_time: string;
  end_time?: string | null;
  description?: string | null;
  exercises?: {
    title: string;
    sets?: { weight_kg?: number | null; reps?: number | null }[];
  }[];
}

export interface HevyWorkoutSession {
  id: string;
  startTime: number;
  endTime?: number;
  exercises: {
    name: string;
    sets: { reps: number; weight: number; weightUnit: string }[];
  }[];
  notes?: string;
  sourceApp: 'hevy';
}

export function toSession(w: HevyApiWorkout): HevyWorkoutSession {
  return {
    id: w.id,
    startTime: new Date(w.start_time).getTime(),
    endTime: w.end_time ? new Date(w.end_time).getTime() : undefined,
    exercises: (w.exercises ?? []).map((e) => ({
      name: e.title,
      // Bodyweight and timed sets have no weight or reps
      sets: (e.sets ?? []).map((s) => ({ reps: s.reps ?? 0, weight: s.weight_kg ?? 0, weightUnit: 'kg' })),
    })),
    notes: w.description || undefined,
    sourceApp: 'hevy',
  };
}

/** One entry per workout id (the incoming one wins), newest first. */
export function mergeSessions(existing: HevyWorkoutSession[], incoming: HevyWorkoutSession[]): HevyWorkoutSession[] {
  const byId = new Map([...existing, ...incoming].map((w) => [w.id, w]));
  return [...byId.values()].sort((a, b) => b.startTime - a.startTime);
}

class HevyService {
  private apiKey: string | null = null;

  setApiKey(key: string) {
    this.apiKey = key || null;
  }

  hasApiKey(): boolean {
    return this.apiKey !== null;
  }

  private async getPage(page: number, pageSize: number, apiKey = this.apiKey) {
    if (!apiKey) throw new Error('Hevy API key not set. Get your key at https://hevy.com/settings?developer');
    const response = await fetch(`${HEVY_API_BASE}/workouts?page=${page}&pageSize=${pageSize}`, {
      headers: { 'api-key': apiKey },
    });
    if (!response.ok) throw new Error(`Hevy API error (HTTP ${response.status})`);
    return (await response.json()) as { page_count?: number; workouts?: HevyApiWorkout[] };
  }

  /** The latest workouts, newest first; stops at the first page with nothing new. */
  async getLatest(knownIds: Set<string> = new Set()): Promise<HevyWorkoutSession[]> {
    const found: HevyWorkoutSession[] = [];
    for (let page = 1; found.length < MAX_WORKOUTS; page++) {
      const { workouts = [], page_count = 1 } = await this.getPage(page, PAGE_SIZE);
      found.push(...workouts.map(toSession));
      if (page >= page_count || !workouts.some((w) => !knownIds.has(w.id))) break;
    }
    return found;
  }

  async validateApiKey(key: string): Promise<boolean> {
    try {
      await this.getPage(1, 1, key);
      return true;
    } catch {
      return false;
    }
  }
}

export const hevyService = new HevyService();
