import { errorText, getLang, locale, t, type Lang } from './i18n';

// ---- Types (mirror the API) ----
export interface User {
  id: number;
  username: string;
  displayName: string;
  /** null = follow the phone's language */
  language: Lang | null;
}

/** What a set counts: repetitions, or seconds held (plank). */
export type Unit = 'reps' | 'seconds';

export interface Exercise {
  id?: number;
  name: string;
  machine: string;
  sets: number;
  /** Target per set; a fixed target is repsMin = repsMax. Seconds when unit is 'seconds'. */
  repsMin: number;
  repsMax: number;
  unit: Unit;
  /** 0 = no weight. */
  targetWeight: number;
  restSeconds: number;
  /** Done back to back with the next exercise; rest comes after the last one of the group. */
  supersetWithNext: boolean;
  notes: string;
}
export interface Day {
  id?: number;
  name: string;
  exercises: Exercise[];
}
export interface Routine {
  id: number;
  name: string;
  description: string;
  crewId: number | null;
  crewName: string | null;
  ownerId: number;
  ownerName: string;
  isOwner: boolean;
  days: Day[];
}
export type RoutineSummary = Omit<Routine, 'days'> & { dayCount: number; updatedAt: string };

export interface SetLog {
  id: number;
  setNumber: number;
  reps: number;
  weight: number;
  restSeconds: number | null;
  completedAt: string;
}
export interface SessionExercise {
  id: number;
  position: number;
  name: string;
  machine: string;
  targetSets: number;
  repsMin: number;
  repsMax: number;
  unit: Unit;
  targetWeight: number;
  restSeconds: number;
  supersetWithNext: boolean;
  notes: string;
  previous: { reps: number; weight: number }[];
  sets: SetLog[];
}
export interface Session {
  id: number;
  routineId: number | null;
  dayId: number | null;
  routineName: string;
  dayName: string;
  startedAt: string;
  finishedAt: string | null;
  currentExerciseId: number | null;
  restEndsAt: string | null;
  notes: string;
  /** Set when this workout was started by joining a crew-mate's. */
  joinedFromSessionId: number | null;
  /** Crew-mates training in the same linked workout. */
  with: Buddy[];
  exercises: SessionExercise[];
}
export interface Buddy {
  userId: number;
  displayName: string;
}
export interface SessionSummary {
  id: number;
  routineName: string;
  dayName: string;
  startedAt: string;
  finishedAt: string;
  durationSeconds: number;
  exerciseCount: number;
  setCount: number;
  volume: number;
}
export interface Crew {
  id: number;
  name: string;
  inviteCode: string;
  ownerId: number;
  members: { id: number; displayName: string; username: string }[];
}
export interface Presence {
  userId: number;
  displayName: string;
  sessionId: number;
  routineName: string;
  dayName: string;
  startedAt: string;
  restEndsAt: string | null;
  exercise: { name: string; machine: string; setsDone: number; setsTotal: number } | null;
  exerciseIndex: number;
  exerciseCount: number;
  totalSetsDone: number;
  totalSetsPlanned: number;
  with: Buddy[];
}

export interface ExerciseSummary {
  name: string;
  sessions: number;
  bestWeight: number;
  bestReps: number;
  unit: Unit;
  lastAt: string;
}
export interface ProgressPoint {
  sessionId: number;
  date: string;
  dayName: string;
  unit: Unit;
  sets: { reps: number; weight: number }[];
  topWeight: number;
  topReps: number;
  est1RM: number;
  volume: number;
  totalReps: number;
}

// ---- Client ----
const TOKEN_KEY = 'gymbuddy.token';
export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = (t: string | null) =>
  t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY);

// Phones' clocks can be off by minutes; timers (rest, partner status) use server time instead.
let clockOffsetMs = 0;
/** Current time according to the server (ms since epoch). */
export const serverNow = () => Date.now() + clockOffsetMs;
function syncClock(res: Response) {
  const header = res.headers.get('date');
  if (!header) return;
  const offset = Date.parse(header) + 500 - Date.now(); // header has 1s resolution → aim for the middle
  // Ignore sub-2s jitter so timers don't twitch on every request.
  if (Math.abs(offset - clockOffsetMs) > 2000) clockOffsetMs = Math.abs(offset) > 2000 ? offset : 0;
}

/** API failure; `message` is already in the user's language when we know the error code. */
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
  ) {
    super(message);
  }
}

async function req<T>(method: string, url: string, body?: unknown): Promise<T> {
  const token = getToken();
  const res = await fetch(`/api${url}`, {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  syncClock(res);
  if (res.status === 401 && token) {
    setToken(null);
    localStorage.removeItem('gymbuddy.user');
    window.location.reload();
  }
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    const code: string | undefined = data.code ?? (res.status >= 500 ? 'server_error' : undefined);
    throw new ApiError(res.status, errorText(code, data.error ?? `Request failed (${res.status})`), code);
  }
  return res.status === 204 ? (undefined as T) : res.json();
}

export const api = {
  register: (username: string, password: string, displayName?: string, inviteCode?: string) =>
    req<{ token: string; user: User }>('POST', '/auth/register', {
      username,
      password,
      displayName,
      inviteCode: inviteCode?.trim() || undefined,
      language: getLang(),
    }),
  login: (username: string, password: string) =>
    req<{ token: string; user: User }>('POST', '/auth/login', { username, password }),
  me: () => req<{ user: User }>('GET', '/auth/me'),
  updateMe: (patch: { displayName?: string; language?: Lang | null }) =>
    req<{ token: string; user: User }>('PATCH', '/auth/me', patch),

  routines: () => req<RoutineSummary[]>('GET', '/routines'),
  routine: (id: number) => req<Routine>('GET', `/routines/${id}`),
  createRoutine: (r: Partial<Routine>) => req<Routine>('POST', '/routines', r),
  saveRoutine: (id: number, r: Partial<Routine>) => req<Routine>('PUT', `/routines/${id}`, r),
  deleteRoutine: (id: number) => req<void>('DELETE', `/routines/${id}`),
  copyRoutine: (id: number) => req<Routine>('POST', `/routines/${id}/copy`),
  /** Reads a routine out of pasted text; returns an unsaved draft for the editor. */
  importRoutine: (text: string) =>
    req<Pick<Routine, 'name' | 'description' | 'crewId' | 'days'>>('POST', '/routines/import', { text }),

  crews: () => req<Crew[]>('GET', '/crews'),
  createCrew: (name: string) => req<Crew>('POST', '/crews', { name }),
  joinCrew: (code: string) => req<Crew>('POST', '/crews/join', { code }),
  leaveCrew: (id: number) => req<void>('DELETE', `/crews/${id}/members/me`),
  presence: () => req<Presence[]>('GET', '/crews/presence'),

  activeSession: () => req<Session | null>('GET', '/sessions/active'),
  /** Start a day of a routine; with `withSessionId`, train together with that crew-mate. */
  startSession: (routineId: number, dayId: number, withSessionId?: number) =>
    req<Session>('POST', '/sessions', { routineId, dayId, withSessionId }),
  /** Train together while both already train, each with their own exercises. */
  linkSession: (id: number, sessionId: number) => req<Session>('POST', `/sessions/${id}/link`, { sessionId }),
  unlinkSession: (id: number) => req<Session>('DELETE', `/sessions/${id}/link`),
  joinSession: (sessionId: number) => req<Session>('POST', '/sessions/join', { sessionId }),
  session: (id: number) => req<Session>('GET', `/sessions/${id}`),
  history: () => req<SessionSummary[]>('GET', '/sessions'),
  updateSession: (id: number, patch: { currentExerciseId?: number; addRestSeconds?: number; notes?: string }) =>
    req<Session>('PATCH', `/sessions/${id}`, patch),
  logSet: (id: number, sessionExerciseId: number, reps: number, weight: number) =>
    req<Session>('POST', `/sessions/${id}/sets`, { sessionExerciseId, reps, weight }),
  endRest: (id: number) => req<Session>('POST', `/sessions/${id}/rest/end`),
  finishSession: (id: number) => req<Session>('POST', `/sessions/${id}/finish`),
  discardSession: (id: number) => req<void>('DELETE', `/sessions/${id}`),
  updateSet: (id: number, patch: { reps?: number; weight?: number }) => req<Session>('PATCH', `/sets/${id}`, patch),
  deleteSet: (id: number) => req<Session>('DELETE', `/sets/${id}`),
  /** Swap an exercise for this workout only; the routine stays as it is. */
  swapExercise: (sessionId: number, exId: number, name: string, machine: string) =>
    req<Session>('PATCH', `/sessions/${sessionId}/exercises/${exId}`, { name, machine }),

  exercises: () => req<ExerciseSummary[]>('GET', '/exercises'),
  progress: (name: string) => req<ProgressPoint[]>('GET', `/exercises/progress?name=${encodeURIComponent(name)}`),
};

// ---- Formatting helpers ----
export const fmtClock = (totalSeconds: number) => {
  const s = Math.max(0, Math.round(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
};
export const fmtDate = (
  iso: string,
  opts: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short' },
) => new Date(iso).toLocaleDateString(locale(), opts);
/** Plain number in the user's locale (1,234.5 or 1.234,5). */
export const fmtNum = (n: number, maxDecimals = 1) =>
  n.toLocaleString(locale(), { maximumFractionDigits: maxDecimals });
export const fmtKg = (n: number) => `${fmtNum(n)} kg`;

/** "8", "8–12", "20–30 s". */
export const fmtGoal = (e: { repsMin: number; repsMax: number; unit: Unit }) => {
  const range = e.repsMin === e.repsMax ? fmtNum(e.repsMin) : `${fmtNum(e.repsMin)}–${fmtNum(e.repsMax)}`;
  return e.unit === 'seconds' ? `${range} s` : range;
};

/** A planned exercise: "4 × 5–7 · 90 kg", "3 × 8–12", "2 × 20–30 s". Weight 0 means no weight. */
export const fmtPlan = (e: { repsMin: number; repsMax: number; unit: Unit; targetWeight: number }, sets: number) =>
  [`${sets} × ${fmtGoal(e)}`, e.targetWeight ? fmtKg(e.targetWeight) : null].filter(Boolean).join(' · ');

/** A done set: "8 × 60 kg", "12 reps", "30 s", "30 s × 10 kg". */
export const fmtSet = (reps: number, weight: number, unit: Unit = 'reps') => {
  if (unit === 'seconds') return weight ? `${fmtNum(reps)} s × ${fmtKg(weight)}` : `${fmtNum(reps)} s`;
  return weight ? `${fmtNum(reps)} × ${fmtKg(weight)}` : t('common.reps', reps);
};

/** The exercises done back to back with `ex` (a superset), in order; just [ex] when it is not in one. */
export function supersetOf<T extends { supersetWithNext: boolean }>(list: T[], ex: T): T[] {
  let start = list.indexOf(ex);
  let end = start;
  if (start < 0) return [ex];
  while (start > 0 && list[start - 1].supersetWithNext) start--;
  while (end < list.length - 1 && list[end].supersetWithNext) end++;
  return list.slice(start, end + 1);
}
