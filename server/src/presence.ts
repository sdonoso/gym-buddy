import type { DB } from './db.js';
import type { SessionRow } from './rows.js';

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
  /** Crew-mates training in the same linked workout ("train together"). */
  with: { userId: number; displayName: string }[];
}

/**
 * Users (other than the owner) whose active sessions are linked with this one.
 * Joining always points at the group's root session, so a group = root + everything joined to it.
 */
export function trainingBuddies(db: DB, sessionId: number): { userId: number; displayName: string }[] {
  const s = db
    .prepare('SELECT id, user_id, joined_from_session_id FROM workout_sessions WHERE id = ?')
    .get(sessionId) as { id: number; user_id: number; joined_from_session_id: number | null } | undefined;
  if (!s) return [];
  const root = s.joined_from_session_id ?? s.id;
  return db
    .prepare(
      `SELECT DISTINCT u.id AS userId, u.display_name AS displayName
         FROM workout_sessions w JOIN users u ON u.id = w.user_id
         WHERE (w.id = ? OR w.joined_from_session_id = ?) AND w.finished_at IS NULL AND w.user_id != ?
         ORDER BY w.started_at`,
    )
    .all(root, root, s.user_id) as { userId: number; displayName: string }[];
}

/** What a user's crew-mates see while they train. Null when not training. */
export function presenceForUser(db: DB, userId: number): Presence | null {
  const s = db
    .prepare(
      `SELECT s.*, u.display_name FROM workout_sessions s JOIN users u ON u.id = s.user_id
       WHERE s.user_id = ? AND s.finished_at IS NULL ORDER BY s.id DESC LIMIT 1`,
    )
    .get(userId) as (SessionRow & { display_name: string }) | undefined;
  if (!s) return null;

  const exercises = db
    .prepare(
      `SELECT se.id, se.name, se.machine, se.target_sets,
         (SELECT COUNT(*) FROM set_logs l WHERE l.session_exercise_id = se.id) AS done
       FROM session_exercises se WHERE se.session_id = ? ORDER BY se.position`,
    )
    .all(s.id) as { id: number; name: string; machine: string; target_sets: number; done: number }[];
  const idx = exercises.findIndex((e) => e.id === s.current_exercise_id);
  const cur = idx >= 0 ? exercises[idx] : null;

  return {
    userId,
    displayName: s.display_name,
    sessionId: s.id,
    routineName: s.routine_name,
    dayName: s.day_name,
    startedAt: s.started_at,
    restEndsAt: s.rest_ends_at,
    exercise: cur ? { name: cur.name, machine: cur.machine, setsDone: cur.done, setsTotal: cur.target_sets } : null,
    exerciseIndex: idx,
    exerciseCount: exercises.length,
    totalSetsDone: exercises.reduce((a, e) => a + e.done, 0),
    totalSetsPlanned: exercises.reduce((a, e) => a + e.target_sets, 0),
    with: trainingBuddies(db, s.id),
  };
}
