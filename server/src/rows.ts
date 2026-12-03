// Row shapes returned by SQLite (snake_case, as stored). Keep in sync with the schema in db.ts.

export type CrewRow = {
  id: number;
  name: string;
  invite_code: string;
  owner_id: number;
  created_at: string;
};

export type MemberRow = { id: number; display_name: string; username: string };

/** What a set counts: repetitions, or seconds held (plank). Set logs store the number in `reps` either way. */
export type Unit = 'reps' | 'seconds';

export type DayExerciseRow = {
  id: number;
  day_id: number;
  position: number;
  name: string;
  machine: string;
  sets: number;
  reps_min: number;
  reps_max: number;
  unit: Unit;
  target_weight: number;
  rest_seconds: number;
  superset_with_next: 0 | 1;
  notes: string;
};

export type SessionExerciseRow = {
  id: number;
  session_id: number;
  position: number;
  name: string;
  machine: string;
  target_sets: number;
  reps_min: number;
  reps_max: number;
  unit: Unit;
  target_weight: number;
  rest_seconds: number;
  superset_with_next: 0 | 1;
  notes: string;
};

export type SessionRow = {
  id: number;
  user_id: number;
  routine_id: number | null;
  day_id: number | null;
  routine_name: string;
  day_name: string;
  started_at: string;
  finished_at: string | null;
  current_exercise_id: number | null;
  rest_ends_at: string | null;
  notes: string;
  joined_from_session_id: number | null;
};
