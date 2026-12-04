import { Router } from 'express';
import { z } from 'zod';
import type { DB } from '../db.js';
import { HttpError } from '../auth.js';
import { idParam, nowIso, parse, type Events } from '../util.js';
import { loadRoutine } from './routines.js';
import { trainingBuddies } from '../presence.js';
import type { SessionExerciseRow, SessionRow } from '../rows.js';

type SetRow = {
  id: number;
  session_exercise_id: number;
  set_number: number;
  reps: number;
  weight: number;
  rest_seconds: number | null;
  completed_at: string;
};

const secondsBetween = (a: string, b: string) => Math.max(0, Math.round((Date.parse(b) - Date.parse(a)) / 1000));

const INSERT_EXERCISE = `INSERT INTO session_exercises (session_id, position, name, machine, target_sets, reps_min, reps_max,
    unit, target_weight, rest_seconds, superset_with_next, notes)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;

/** The exercises done back to back with `exId`: the run of exercises linked by "superset with next". */
export function supersetGroup<T extends { id: number; superset_with_next: 0 | 1 }>(ordered: T[], exId: number): T[] {
  const i = ordered.findIndex((e) => e.id === exId);
  if (i < 0) return [];
  let start = i;
  while (start > 0 && ordered[start - 1].superset_with_next) start--;
  let end = i;
  while (end < ordered.length - 1 && ordered[end].superset_with_next) end++;
  return ordered.slice(start, end + 1);
}

/**
 * After a set of `exId`: what comes next. Inside a superset you go straight to the next exercise
 * of the group that still has sets; after the last one of a round you rest (with the rest of the
 * group's last exercise) and start the next round from the first exercise that still has sets.
 */
function afterSet(db: DB, sessionId: number, exId: number) {
  const ordered = db
    .prepare(
      `SELECT se.*, (SELECT COUNT(*) FROM set_logs l WHERE l.session_exercise_id = se.id) AS done
       FROM session_exercises se WHERE se.session_id = ? ORDER BY se.position`,
    )
    .all(sessionId) as (SessionExerciseRow & { done: number })[];
  const group = supersetGroup(ordered, exId);
  const i = group.findIndex((e) => e.id === exId);
  const left = (e: { done: number; target_sets: number }) => e.done < e.target_sets;
  const nextInRound = group.slice(i + 1).find(left);
  if (nextInRound) return { restSeconds: 0, currentId: nextInRound.id };
  const restSeconds = group[group.length - 1].rest_seconds;
  return { restSeconds, currentId: (group.find(left) ?? group[i]).id };
}

function sessionRow(db: DB, id: number, userId: number): SessionRow {
  const s = db.prepare('SELECT * FROM workout_sessions WHERE id = ? AND user_id = ?').get(id, userId) as
    SessionRow | undefined;
  if (!s) throw new HttpError(404, 'Workout not found', 'workout_not_found');
  return s;
}

/** Sets of the same exercise (by name) from this user's most recent finished workout before `before`. */
function previousSets(db: DB, userId: number, name: string, before: string) {
  const prev = db
    .prepare(
      `SELECT se.id FROM session_exercises se JOIN workout_sessions s ON s.id = se.session_id
       WHERE s.user_id = ? AND s.finished_at IS NOT NULL AND se.name = ? COLLATE NOCASE AND s.started_at < ?
         AND EXISTS (SELECT 1 FROM set_logs l WHERE l.session_exercise_id = se.id)
       ORDER BY s.started_at DESC LIMIT 1`,
    )
    .get(userId, name, before) as { id: number } | undefined;
  if (!prev) return [];
  return db
    .prepare('SELECT reps, weight FROM set_logs WHERE session_exercise_id = ? ORDER BY set_number')
    .all(prev.id) as {
    reps: number;
    weight: number;
  }[];
}

export function loadSession(db: DB, id: number, userId: number) {
  const s = sessionRow(db, id, userId);
  const exercises = db
    .prepare('SELECT * FROM session_exercises WHERE session_id = ? ORDER BY position')
    .all(id) as SessionExerciseRow[];
  const setStmt = db.prepare('SELECT * FROM set_logs WHERE session_exercise_id = ? ORDER BY set_number');
  return {
    id: s.id,
    routineId: s.routine_id,
    dayId: s.day_id,
    routineName: s.routine_name,
    dayName: s.day_name,
    startedAt: s.started_at,
    finishedAt: s.finished_at,
    currentExerciseId: s.current_exercise_id,
    restEndsAt: s.rest_ends_at,
    notes: s.notes,
    joinedFromSessionId: s.joined_from_session_id,
    with: s.finished_at ? [] : trainingBuddies(db, s.id),
    exercises: exercises.map((e) => ({
      id: e.id,
      position: e.position,
      name: e.name,
      machine: e.machine,
      targetSets: e.target_sets,
      repsMin: e.reps_min,
      repsMax: e.reps_max,
      unit: e.unit,
      targetWeight: e.target_weight,
      restSeconds: e.rest_seconds,
      supersetWithNext: e.superset_with_next === 1,
      notes: e.notes,
      previous: previousSets(db, userId, e.name, s.started_at),
      sets: (setStmt.all(e.id) as SetRow[]).map((l) => ({
        id: l.id,
        setNumber: l.set_number,
        reps: l.reps,
        weight: l.weight,
        restSeconds: l.rest_seconds,
        completedAt: l.completed_at,
      })),
    })),
  };
}

/** Closes the open rest period: the latest set without a rest value gets the real elapsed time. */
function closeRest(db: DB, sessionId: number, at: string) {
  const last = db
    .prepare(
      `SELECT l.* FROM set_logs l JOIN session_exercises se ON se.id = l.session_exercise_id
       WHERE se.session_id = ? ORDER BY l.completed_at DESC, l.id DESC LIMIT 1`,
    )
    .get(sessionId) as SetRow | undefined;
  if (last && last.rest_seconds === null) {
    db.prepare('UPDATE set_logs SET rest_seconds = ? WHERE id = ?').run(secondsBetween(last.completed_at, at), last.id);
  }
  db.prepare('UPDATE workout_sessions SET rest_ends_at = NULL WHERE id = ?').run(sessionId);
}

function assertActive(s: SessionRow) {
  if (s.finished_at) throw new HttpError(409, 'This workout is already finished', 'workout_finished');
}

export function sessionRoutes(db: DB, events: Events) {
  const r = Router();

  /** Presence of everyone in a training group changes when someone joins or leaves it. */
  const notifyGroup = (me: number, buddies: { userId: number }[]) => {
    events.presenceChanged(me);
    buddies.forEach((b) => events.presenceChanged(b.userId));
  };

  /** A crew-mate's workout that is running now, or 404. */
  const partnerSession = (me: number, sessionId: number): SessionRow => {
    const partner = db
      .prepare(
        `SELECT s.* FROM workout_sessions s
         WHERE s.id = ? AND s.finished_at IS NULL AND s.user_id != ?
           AND EXISTS (SELECT 1 FROM crew_members a JOIN crew_members b ON a.crew_id = b.crew_id
                       WHERE a.user_id = s.user_id AND b.user_id = ?)`,
      )
      .get(sessionId, me, me) as SessionRow | undefined;
    if (!partner) throw new HttpError(404, 'That workout is not active anymore', 'partner_workout_ended');
    return partner;
  };

  /**
   * "Train together" links workouts, whatever each person trains. A group is a root session plus
   * everything pointing at it; linking moves my whole group under the partner's root.
   */
  const link = (mine: SessionRow, partner: SessionRow) => {
    const root = partner.joined_from_session_id ?? partner.id;
    const myRoot = mine.joined_from_session_id ?? mine.id;
    if (root === myRoot) return;
    db.prepare('UPDATE workout_sessions SET joined_from_session_id = ? WHERE id = ? OR joined_from_session_id = ?').run(
      root,
      myRoot,
      myRoot,
    );
  };

  /** Take one workout out of its group; if it was the root, the earliest joiner takes over. */
  const unlink = (sessionId: number) => {
    db.prepare('UPDATE workout_sessions SET joined_from_session_id = NULL WHERE id = ?').run(sessionId);
    const joiners = db
      .prepare('SELECT id FROM workout_sessions WHERE joined_from_session_id = ? ORDER BY started_at')
      .all(sessionId) as { id: number }[];
    if (!joiners.length) return;
    const [newRoot, ...rest] = joiners;
    db.prepare('UPDATE workout_sessions SET joined_from_session_id = NULL WHERE id = ?').run(newRoot.id);
    for (const j of rest)
      db.prepare('UPDATE workout_sessions SET joined_from_session_id = ? WHERE id = ?').run(newRoot.id, j.id);
  };

  /** History: finished workouts, newest first, with summary numbers. */
  r.get('/', (req, res) => {
    const limit = Math.min(Number(req.query.limit) || 50, 200);
    const rows = db
      .prepare(
        `SELECT s.id, s.routine_name, s.day_name, s.started_at, s.finished_at,
           (SELECT COUNT(*) FROM session_exercises se WHERE se.session_id = s.id
              AND EXISTS (SELECT 1 FROM set_logs l WHERE l.session_exercise_id = se.id)) AS exercise_count,
           (SELECT COUNT(*) FROM set_logs l JOIN session_exercises se ON se.id = l.session_exercise_id
              WHERE se.session_id = s.id) AS set_count,
           (SELECT COALESCE(SUM(l.reps * l.weight), 0) FROM set_logs l JOIN session_exercises se ON se.id = l.session_exercise_id
              WHERE se.session_id = s.id AND se.unit = 'reps') AS volume
         FROM workout_sessions s WHERE s.user_id = ? AND s.finished_at IS NOT NULL
         ORDER BY s.started_at DESC LIMIT ?`,
      )
      .all(req.user!.id, limit) as {
      id: number;
      routine_name: string;
      day_name: string;
      started_at: string;
      finished_at: string;
      exercise_count: number;
      set_count: number;
      volume: number;
    }[];
    res.json(
      rows.map((x) => ({
        id: x.id,
        routineName: x.routine_name,
        dayName: x.day_name,
        startedAt: x.started_at,
        finishedAt: x.finished_at,
        durationSeconds: secondsBetween(x.started_at, x.finished_at),
        exerciseCount: x.exercise_count,
        setCount: x.set_count,
        volume: x.volume,
      })),
    );
  });

  r.get('/active', (req, res) => {
    const s = db
      .prepare('SELECT id FROM workout_sessions WHERE user_id = ? AND finished_at IS NULL ORDER BY id DESC LIMIT 1')
      .get(req.user!.id) as { id: number } | undefined;
    res.json(s ? loadSession(db, s.id, req.user!.id) : null);
  });

  r.post('/', (req, res) => {
    const me = req.user!.id;
    const { routineId, dayId, withSessionId } = parse(
      z.object({
        routineId: z.number().int().positive(),
        dayId: z.number().int().positive(),
        // Train together with a crew-mate, each with their own routine.
        withSessionId: z.number().int().positive().optional(),
      }),
      req.body,
    );
    const partner = withSessionId ? partnerSession(me, withSessionId) : null;
    const active = db.prepare('SELECT id FROM workout_sessions WHERE user_id = ? AND finished_at IS NULL').get(me);
    if (active)
      throw new HttpError(
        409,
        'You already have a workout in progress. Finish or discard it first.',
        'workout_in_progress',
      );
    const routine = loadRoutine(db, routineId, me);
    const day = routine.days.find((d) => d.id === dayId);
    if (!day) throw new HttpError(404, 'Day not found in routine', 'day_not_found');

    const id = db.transaction(() => {
      const id = Number(
        db
          .prepare(
            `INSERT INTO workout_sessions (user_id, routine_id, day_id, routine_name, day_name, started_at)
             VALUES (?, ?, ?, ?, ?, ?)`,
          )
          .run(me, routine.id, day.id, routine.name, day.name, nowIso()).lastInsertRowid,
      );
      let firstExId: number | null = null;
      day.exercises.forEach((e, i) => {
        const exId = Number(
          db
            .prepare(INSERT_EXERCISE)
            .run(
              id,
              i,
              e.name,
              e.machine,
              e.sets,
              e.repsMin,
              e.repsMax,
              e.unit,
              e.targetWeight,
              e.restSeconds,
              e.supersetWithNext ? 1 : 0,
              e.notes,
            ).lastInsertRowid,
        );
        firstExId ??= exId;
      });
      db.prepare('UPDATE workout_sessions SET current_exercise_id = ? WHERE id = ?').run(firstExId, id);
      if (partner) link(sessionRow(db, id, me), partner);
      return id;
    })();
    if (partner) notifyGroup(me, trainingBuddies(db, id));
    else events.presenceChanged(me);
    res.status(201).json(loadSession(db, id, me));
  });

  /** "Train together": start the same workout a crew-mate is doing right now. */
  r.post('/join', (req, res) => {
    const me = req.user!.id;
    const { sessionId } = parse(z.object({ sessionId: z.number().int().positive() }), req.body);
    const partner = partnerSession(me, sessionId);
    const active = db.prepare('SELECT id FROM workout_sessions WHERE user_id = ? AND finished_at IS NULL').get(me);
    if (active)
      throw new HttpError(
        409,
        'You already have a workout in progress. Finish or discard it first.',
        'workout_in_progress',
      );

    // Keep the routine link only if I'm allowed to see that routine (it's shared with my crew).
    let routineId: number | null = null;
    let dayId: number | null = null;
    if (partner.routine_id) {
      try {
        loadRoutine(db, partner.routine_id, me);
        routineId = partner.routine_id;
        dayId = partner.day_id;
      } catch {
        /* private routine: still join, from the snapshot */
      }
    }
    const root = partner.joined_from_session_id ?? partner.id;
    const myLastTop = db.prepare(
      `SELECT l.weight FROM set_logs l JOIN session_exercises se ON se.id = l.session_exercise_id
       JOIN workout_sessions s ON s.id = se.session_id
       WHERE s.user_id = ? AND s.finished_at IS NOT NULL AND se.name = ? COLLATE NOCASE
       ORDER BY s.started_at DESC, l.weight DESC LIMIT 1`,
    );

    const id = db.transaction(() => {
      const id = Number(
        db
          .prepare(
            `INSERT INTO workout_sessions (user_id, routine_id, day_id, routine_name, day_name, started_at, joined_from_session_id)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(me, routineId, dayId, partner.routine_name, partner.day_name, nowIso(), root).lastInsertRowid,
      );
      const exs = db
        .prepare('SELECT * FROM session_exercises WHERE session_id = ? ORDER BY position')
        .all(partner.id) as SessionExerciseRow[];
      let currentId: number | null = null;
      for (const e of exs) {
        // Same exercises and machines as my partner, but MY weights when I've done it before.
        const mine = myLastTop.get(me, e.name) as { weight: number } | undefined;
        const newId = Number(
          db
            .prepare(INSERT_EXERCISE)
            .run(
              id,
              e.position,
              e.name,
              e.machine,
              e.target_sets,
              e.reps_min,
              e.reps_max,
              e.unit,
              mine?.weight ?? e.target_weight,
              e.rest_seconds,
              e.superset_with_next,
              e.notes,
            ).lastInsertRowid,
        );
        if (e.id === partner.current_exercise_id) currentId = newId; // start where my partner is
        currentId ??= newId;
      }
      db.prepare('UPDATE workout_sessions SET current_exercise_id = ? WHERE id = ?').run(currentId, id);
      return id;
    })();
    notifyGroup(me, trainingBuddies(db, id));
    res.status(201).json(loadSession(db, id, me));
  });

  /** Train together while both already train, each keeping their own exercises. */
  r.post('/:id/link', (req, res) => {
    const me = req.user!.id;
    const mine = sessionRow(db, idParam(req.params.id), me);
    assertActive(mine);
    const { sessionId } = parse(z.object({ sessionId: z.number().int().positive() }), req.body);
    const partner = partnerSession(me, sessionId);
    db.transaction(() => link(mine, partner))();
    notifyGroup(me, trainingBuddies(db, mine.id));
    res.json(loadSession(db, mine.id, me));
  });

  /** Stop training together; my workout goes on. */
  r.delete('/:id/link', (req, res) => {
    const me = req.user!.id;
    const mine = sessionRow(db, idParam(req.params.id), me);
    assertActive(mine);
    const before = trainingBuddies(db, mine.id);
    db.transaction(() => unlink(mine.id))();
    notifyGroup(me, before);
    res.json(loadSession(db, mine.id, me));
  });

  r.get('/:id', (req, res) => res.json(loadSession(db, idParam(req.params.id), req.user!.id)));

  /** Switch current exercise / adjust rest timer / write notes. */
  r.patch('/:id', (req, res) => {
    const me = req.user!.id;
    const s = sessionRow(db, idParam(req.params.id), me);
    const body = parse(
      z.object({
        currentExerciseId: z.number().int().positive().optional(),
        addRestSeconds: z.number().int().min(-600).max(600).optional(),
        notes: z.string().max(1000).optional(),
      }),
      req.body,
    );
    // Notes can still be written after the workout ends (on the summary screen).
    if (body.currentExerciseId !== undefined || body.addRestSeconds !== undefined) assertActive(s);
    if (body.currentExerciseId !== undefined) {
      const ok = db
        .prepare('SELECT 1 FROM session_exercises WHERE id = ? AND session_id = ?')
        .get(body.currentExerciseId, s.id);
      if (!ok) throw new HttpError(400, 'Exercise is not part of this workout', 'exercise_not_in_workout');
      db.prepare('UPDATE workout_sessions SET current_exercise_id = ? WHERE id = ?').run(body.currentExerciseId, s.id);
    }
    if (body.addRestSeconds !== undefined && s.rest_ends_at) {
      const ends = new Date(Date.parse(s.rest_ends_at) + body.addRestSeconds * 1000).toISOString();
      db.prepare('UPDATE workout_sessions SET rest_ends_at = ? WHERE id = ?').run(ends, s.id);
    }
    if (body.notes !== undefined)
      db.prepare('UPDATE workout_sessions SET notes = ? WHERE id = ?').run(body.notes, s.id);
    events.presenceChanged(me);
    res.json(loadSession(db, s.id, me));
  });

  /**
   * Swap an exercise for this workout only (machine taken, sore shoulder...). The routine is not touched.
   * Only before any set of it is logged, so a workout never mixes two exercises under one name.
   */
  r.patch('/:id/exercises/:exId', (req, res) => {
    const me = req.user!.id;
    const s = sessionRow(db, idParam(req.params.id), me);
    assertActive(s);
    const body = parse(
      z.object({ name: z.string().trim().min(1).max(80), machine: z.string().trim().max(60).default('') }),
      req.body,
    );
    const ex = db
      .prepare('SELECT * FROM session_exercises WHERE id = ? AND session_id = ?')
      .get(idParam(req.params.exId), s.id) as SessionExerciseRow | undefined;
    if (!ex) throw new HttpError(400, 'Exercise is not part of this workout', 'exercise_not_in_workout');
    const logged = db.prepare('SELECT 1 FROM set_logs WHERE session_exercise_id = ?').get(ex.id);
    if (logged) throw new HttpError(409, 'Sets are already logged for this exercise', 'exercise_has_sets');

    // Start from what I lifted last time on the new exercise; otherwise no weight to aim for.
    const last = previousSets(db, me, body.name, s.started_at);
    const weight = last.length ? Math.max(...last.map((l) => l.weight)) : 0;
    db.prepare('UPDATE session_exercises SET name = ?, machine = ?, target_weight = ?, notes = ? WHERE id = ?').run(
      body.name,
      body.machine,
      weight,
      '',
      ex.id,
    );
    events.presenceChanged(me);
    res.json(loadSession(db, s.id, me));
  });

  /** Mark a set as done → starts the rest timer (or moves on inside a superset). */
  r.post('/:id/sets', (req, res) => {
    const me = req.user!.id;
    const s = sessionRow(db, idParam(req.params.id), me);
    assertActive(s);
    const body = parse(
      z.object({
        sessionExerciseId: z.number().int().positive(),
        reps: z.number().int().min(0).max(600),
        weight: z.number().min(0).max(2000),
      }),
      req.body,
    );
    const ex = db
      .prepare('SELECT * FROM session_exercises WHERE id = ? AND session_id = ?')
      .get(body.sessionExerciseId, s.id) as SessionExerciseRow | undefined;
    if (!ex) throw new HttpError(400, 'Exercise is not part of this workout', 'exercise_not_in_workout');

    const now = nowIso();
    db.transaction(() => {
      closeRest(db, s.id, now);
      const { n } = db.prepare('SELECT COUNT(*) AS n FROM set_logs WHERE session_exercise_id = ?').get(ex.id) as {
        n: number;
      };
      db.prepare(
        'INSERT INTO set_logs (session_exercise_id, set_number, reps, weight, completed_at) VALUES (?, ?, ?, ?, ?)',
      ).run(ex.id, n + 1, body.reps, body.weight, now);
      const next = afterSet(db, s.id, ex.id);
      const restEnds = new Date(Date.parse(now) + next.restSeconds * 1000).toISOString();
      db.prepare('UPDATE workout_sessions SET rest_ends_at = ?, current_exercise_id = ? WHERE id = ?').run(
        next.restSeconds > 0 ? restEnds : null,
        next.currentId,
        s.id,
      );
    })();
    events.presenceChanged(me);
    res.status(201).json(loadSession(db, s.id, me));
  });

  /** Stop the rest timer (skip, or "ready for next set"): records actual rest. */
  r.post('/:id/rest/end', (req, res) => {
    const me = req.user!.id;
    const s = sessionRow(db, idParam(req.params.id), me);
    assertActive(s);
    db.transaction(() => closeRest(db, s.id, nowIso()))();
    events.presenceChanged(me);
    res.json(loadSession(db, s.id, me));
  });

  r.post('/:id/finish', (req, res) => {
    const me = req.user!.id;
    const s = sessionRow(db, idParam(req.params.id), me);
    assertActive(s);
    const buddies = trainingBuddies(db, s.id);
    db.prepare('UPDATE workout_sessions SET finished_at = ?, rest_ends_at = NULL WHERE id = ?').run(nowIso(), s.id);
    notifyGroup(me, buddies);
    res.json(loadSession(db, s.id, me));
  });

  r.delete('/:id', (req, res) => {
    const me = req.user!.id;
    const s = sessionRow(db, idParam(req.params.id), me);
    const buddies = s.finished_at ? [] : trainingBuddies(db, s.id);
    db.transaction(() => {
      unlink(s.id); // others in the group keep training together
      db.prepare('DELETE FROM workout_sessions WHERE id = ?').run(s.id);
    })();
    notifyGroup(me, buddies);
    res.status(204).end();
  });

  return r;
}

/** Edit / delete a single logged set (fix typos during or after a workout). */
export function setRoutes(db: DB, events: Events) {
  const r = Router();
  const owned = (id: number, userId: number) => {
    const row = db
      .prepare(
        `SELECT l.id, se.id AS ex_id, s.id AS session_id FROM set_logs l
         JOIN session_exercises se ON se.id = l.session_exercise_id
         JOIN workout_sessions s ON s.id = se.session_id WHERE l.id = ? AND s.user_id = ?`,
      )
      .get(id, userId) as { id: number; ex_id: number; session_id: number } | undefined;
    if (!row) throw new HttpError(404, 'Set not found', 'set_not_found');
    return row;
  };

  r.patch('/:id', (req, res) => {
    const me = req.user!.id;
    const row = owned(idParam(req.params.id), me);
    const body = parse(
      z.object({
        reps: z.number().int().min(0).max(600).optional(),
        weight: z.number().min(0).max(2000).optional(),
        restSeconds: z.number().int().min(0).max(3600).optional(),
      }),
      req.body,
    );
    db.prepare(
      `UPDATE set_logs SET reps = COALESCE(?, reps), weight = COALESCE(?, weight), rest_seconds = COALESCE(?, rest_seconds)
       WHERE id = ?`,
    ).run(body.reps ?? null, body.weight ?? null, body.restSeconds ?? null, row.id);
    events.presenceChanged(me);
    res.json(loadSession(db, row.session_id, me));
  });

  r.delete('/:id', (req, res) => {
    const me = req.user!.id;
    const row = owned(idParam(req.params.id), me);
    db.transaction(() => {
      db.prepare('DELETE FROM set_logs WHERE id = ?').run(row.id);
      // Renumber remaining sets of that exercise.
      const rest = db
        .prepare('SELECT id FROM set_logs WHERE session_exercise_id = ? ORDER BY set_number')
        .all(row.ex_id) as {
        id: number;
      }[];
      rest.forEach((s, i) => db.prepare('UPDATE set_logs SET set_number = ? WHERE id = ?').run(i + 1, s.id));
    })();
    events.presenceChanged(me);
    res.json(loadSession(db, row.session_id, me));
  });

  return r;
}
