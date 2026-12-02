// ---- Types (mirror the API) ----
export interface User { id: number; username: string; displayName: string }

export interface Exercise {
  id?: number;
  name: string;
  machine: string;
  sets: number;
  targetReps: number;
  targetWeight: number;
  restSeconds: number;
  notes: string;
}
export interface Day { id?: number; name: string; exercises: Exercise[] }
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

export interface SetLog { id: number; setNumber: number; reps: number; weight: number; restSeconds: number | null; completedAt: string }
export interface SessionExercise {
  id: number;
  position: number;
  name: string;
  machine: string;
  targetSets: number;
  targetReps: number;
  targetWeight: number;
  restSeconds: number;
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
  exercises: SessionExercise[];
}
export interface SessionSummary {
  id: number; routineName: string; dayName: string; startedAt: string; finishedAt: string;
  durationSeconds: number; exerciseCount: number; setCount: number; volume: number;
}
export interface Crew {
  id: number; name: string; inviteCode: string; ownerId: number;
  members: { id: number; displayName: string; username: string }[];
}
export interface Presence {
  userId: number; displayName: string; sessionId: number; routineName: string; dayName: string;
  startedAt: string; restEndsAt: string | null;
  exercise: { name: string; machine: string; setsDone: number; setsTotal: number } | null;
  exerciseIndex: number; exerciseCount: number; totalSetsDone: number; totalSetsPlanned: number;
}

// ---- Client ----
const TOKEN_KEY = 'gymbuddy.token';
export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = (t: string | null) => (t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY));

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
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
  if (res.status === 401 && token) {
    setToken(null);
    window.location.reload();
  }
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new ApiError(res.status, data.error ?? `Request failed (${res.status})`);
  }
  return res.status === 204 ? (undefined as T) : res.json();
}

export const api = {
  register: (username: string, password: string, displayName?: string) =>
    req<{ token: string; user: User }>('POST', '/auth/register', { username, password, displayName }),
  login: (username: string, password: string) => req<{ token: string; user: User }>('POST', '/auth/login', { username, password }),
  me: () => req<{ user: User }>('GET', '/auth/me'),

  routines: () => req<RoutineSummary[]>('GET', '/routines'),
  routine: (id: number) => req<Routine>('GET', `/routines/${id}`),
  createRoutine: (r: Partial<Routine>) => req<Routine>('POST', '/routines', r),
  saveRoutine: (id: number, r: Partial<Routine>) => req<Routine>('PUT', `/routines/${id}`, r),
  deleteRoutine: (id: number) => req<void>('DELETE', `/routines/${id}`),
  copyRoutine: (id: number) => req<Routine>('POST', `/routines/${id}/copy`),

  crews: () => req<Crew[]>('GET', '/crews'),
  createCrew: (name: string) => req<Crew>('POST', '/crews', { name }),
  joinCrew: (code: string) => req<Crew>('POST', '/crews/join', { code }),
  leaveCrew: (id: number) => req<void>('DELETE', `/crews/${id}/members/me`),
  presence: () => req<Presence[]>('GET', '/crews/presence'),

  activeSession: () => req<Session | null>('GET', '/sessions/active'),
  startSession: (routineId: number, dayId: number) => req<Session>('POST', '/sessions', { routineId, dayId }),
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
};

// ---- Formatting helpers ----
export const fmtClock = (totalSeconds: number) => {
  const s = Math.max(0, Math.round(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
};
export const fmtDate = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
export const fmtKg = (n: number) => `${Number.isInteger(n) ? n : n.toFixed(1)} kg`;
