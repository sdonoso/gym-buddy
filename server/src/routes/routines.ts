import { Router } from 'express';
import { z } from 'zod';
import type { DB } from '../db.js';
import { HttpError } from '../auth.js';
import { idParam, nowIso, parse } from '../util.js';
import { isCrewMember } from './crews.js';
import type { DayExerciseRow } from '../rows.js';

export const exerciseSchema = z
  .object({
    id: z.number().int().positive().optional(),
    name: z.string().trim().min(1).max(80),
    machine: z.string().trim().max(60).default(''),
    sets: z.number().int().min(1).max(20),
    /** Target range; a fixed target is min = max. Counts reps, or seconds when unit is 'seconds'. */
    repsMin: z.number().int().min(1).max(600),
    repsMax: z.number().int().min(1).max(600),
    unit: z.enum(['reps', 'seconds']).default('reps'),
    /** 0 = no weight (body weight). */
    targetWeight: z.number().min(0).max(2000),
    restSeconds: z.number().int().min(0).max(900),
    /** Alternate with the next exercise; rest only after the last one of the group. */
    supersetWithNext: z.boolean().default(false),
    notes: z.string().max(500).default(''),
  })
  .refine((e) => e.repsMax >= e.repsMin, { message: 'repsMax must be at least repsMin', path: ['repsMax'] });
const daySchema = z.object({
  id: z.number().int().positive().optional(),
  name: z.string().trim().min(1).max(60),
  exercises: z.array(exerciseSchema).max(40).default([]),
});
export const routineSchema = z.object({
  name: z.string().trim().min(1).max(80),
  description: z.string().max(500).default(''),
  crewId: z.number().int().positive().nullable().default(null),
  days: z.array(daySchema).max(14).default([]),
});
export type RoutineInput = z.infer<typeof routineSchema>;

type RoutineRow = {
  id: number;
  owner_id: number;
  crew_id: number | null;
  name: string;
  description: string;
  updated_at: string;
  owner_name: string;
  crew_name: string | null;
};

export function loadRoutine(db: DB, id: number, userId: number) {
  const r = db
    .prepare(
      `SELECT r.*, u.display_name AS owner_name, c.name AS crew_name
       FROM routines r JOIN users u ON u.id = r.owner_id LEFT JOIN crews c ON c.id = r.crew_id
       WHERE r.id = ?`,
    )
    .get(id) as RoutineRow | undefined;
  if (!r) throw new HttpError(404, 'Routine not found', 'routine_not_found');
  const canView = r.owner_id === userId || (r.crew_id !== null && isCrewMember(db, r.crew_id, userId));
  if (!canView) throw new HttpError(404, 'Routine not found', 'routine_not_found');

  const days = db.prepare('SELECT * FROM routine_days WHERE routine_id = ? ORDER BY position').all(id) as {
    id: number;
    name: string;
    position: number;
  }[];
  const exStmt = db.prepare('SELECT * FROM day_exercises WHERE day_id = ? ORDER BY position');
  return {
    id: r.id,
    name: r.name,
    description: r.description,
    crewId: r.crew_id,
    crewName: r.crew_name,
    ownerId: r.owner_id,
    ownerName: r.owner_name,
    isOwner: r.owner_id === userId,
    updatedAt: r.updated_at,
    days: days.map((d) => ({
      id: d.id,
      name: d.name,
      exercises: (exStmt.all(d.id) as DayExerciseRow[]).map((e) => ({
        id: e.id,
        name: e.name,
        machine: e.machine,
        sets: e.sets,
        repsMin: e.reps_min,
        repsMax: e.reps_max,
        unit: e.unit,
        targetWeight: e.target_weight,
        restSeconds: e.rest_seconds,
        supersetWithNext: e.superset_with_next === 1,
        notes: e.notes,
      })),
    })),
  };
}

/** Upserts the full day/exercise tree, keeping ids of existing items stable. */
function saveTree(db: DB, routineId: number, days: RoutineInput['days']) {
  const existingDays = new Set(
    (db.prepare('SELECT id FROM routine_days WHERE routine_id = ?').all(routineId) as { id: number }[]).map(
      (d) => d.id,
    ),
  );
  const keptDays = new Set<number>();
  days.forEach((day, dIdx) => {
    let dayId: number;
    if (day.id && existingDays.has(day.id)) {
      dayId = day.id;
      db.prepare('UPDATE routine_days SET name = ?, position = ? WHERE id = ?').run(day.name, dIdx, dayId);
    } else {
      dayId = Number(
        db
          .prepare('INSERT INTO routine_days (routine_id, position, name) VALUES (?, ?, ?)')
          .run(routineId, dIdx, day.name).lastInsertRowid,
      );
    }
    keptDays.add(dayId);

    const existingEx = new Set(
      (db.prepare('SELECT id FROM day_exercises WHERE day_id = ?').all(dayId) as { id: number }[]).map((e) => e.id),
    );
    const keptEx = new Set<number>();
    day.exercises.forEach((e, eIdx) => {
      // The last exercise of a day cannot be "superset with next".
      const superset = e.supersetWithNext && eIdx < day.exercises.length - 1 ? 1 : 0;
      const vals = [
        e.name,
        e.machine,
        e.sets,
        e.repsMin,
        e.repsMax,
        e.unit,
        e.targetWeight,
        e.restSeconds,
        superset,
        e.notes,
        eIdx,
      ];
      if (e.id && existingEx.has(e.id)) {
        db.prepare(
          `UPDATE day_exercises SET name=?, machine=?, sets=?, reps_min=?, reps_max=?, unit=?, target_weight=?,
             rest_seconds=?, superset_with_next=?, notes=?, position=?
           WHERE id = ?`,
        ).run(...vals, e.id);
        keptEx.add(e.id);
      } else {
        const id = db
          .prepare(
            `INSERT INTO day_exercises (name, machine, sets, reps_min, reps_max, unit, target_weight, rest_seconds,
               superset_with_next, notes, position, day_id)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(...vals, dayId).lastInsertRowid;
        keptEx.add(Number(id));
      }
    });
    for (const id of existingEx) if (!keptEx.has(id)) db.prepare('DELETE FROM day_exercises WHERE id = ?').run(id);
  });
  for (const id of existingDays) if (!keptDays.has(id)) db.prepare('DELETE FROM routine_days WHERE id = ?').run(id);
}

function assertCrewAllowed(db: DB, crewId: number | null, userId: number) {
  if (crewId !== null && !isCrewMember(db, crewId, userId))
    throw new HttpError(403, 'You are not in that crew', 'not_in_crew');
}

export function routineRoutes(db: DB) {
  const r = Router();

  /** My routines + routines shared to my crews by others. */
  r.get('/', (req, res) => {
    const me = req.user!.id;
    const rows = db
      .prepare(
        `SELECT r.id, r.name, r.description, r.crew_id, r.owner_id, r.updated_at, u.display_name AS owner_name,
                c.name AS crew_name,
                (SELECT COUNT(*) FROM routine_days d WHERE d.routine_id = r.id) AS day_count
         FROM routines r JOIN users u ON u.id = r.owner_id LEFT JOIN crews c ON c.id = r.crew_id
         WHERE r.owner_id = ?
            OR r.crew_id IN (SELECT crew_id FROM crew_members WHERE user_id = ?)
         ORDER BY r.updated_at DESC`,
      )
      .all(me, me) as (Omit<RoutineRow, 'description'> & { description: string; day_count: number })[];
    res.json(
      rows.map((x) => ({
        id: x.id,
        name: x.name,
        description: x.description,
        crewId: x.crew_id,
        crewName: x.crew_name,
        ownerId: x.owner_id,
        ownerName: x.owner_name,
        isOwner: x.owner_id === me,
        dayCount: x.day_count,
        updatedAt: x.updated_at,
      })),
    );
  });

  r.post('/', (req, res) => {
    const me = req.user!.id;
    const body = parse(routineSchema, req.body);
    assertCrewAllowed(db, body.crewId, me);
    const id = db.transaction(() => {
      const id = Number(
        db
          .prepare('INSERT INTO routines (owner_id, crew_id, name, description) VALUES (?, ?, ?, ?)')
          .run(me, body.crewId, body.name, body.description).lastInsertRowid,
      );
      saveTree(db, id, body.days);
      return id;
    })();
    res.status(201).json(loadRoutine(db, id, me));
  });

  r.get('/:id', (req, res) => res.json(loadRoutine(db, idParam(req.params.id), req.user!.id)));

  r.put('/:id', (req, res) => {
    const me = req.user!.id;
    const id = idParam(req.params.id);
    const current = loadRoutine(db, id, me);
    if (!current.isOwner)
      throw new HttpError(403, 'Only the owner can edit this routine. Copy it instead.', 'routine_not_owner');
    const body = parse(routineSchema, req.body);
    assertCrewAllowed(db, body.crewId, me);
    db.transaction(() => {
      db.prepare('UPDATE routines SET name=?, description=?, crew_id=?, updated_at=? WHERE id=?').run(
        body.name,
        body.description,
        body.crewId,
        nowIso(),
        id,
      );
      saveTree(db, id, body.days);
    })();
    res.json(loadRoutine(db, id, me));
  });

  r.delete('/:id', (req, res) => {
    const me = req.user!.id;
    const id = idParam(req.params.id);
    if (!loadRoutine(db, id, me).isOwner)
      throw new HttpError(403, 'Only the owner can delete this routine', 'routine_not_owner');
    db.prepare('DELETE FROM routines WHERE id = ?').run(id);
    res.status(204).end();
  });

  /** Copy any routine I can see into my own (private) routines. */
  r.post('/:id/copy', (req, res) => {
    const me = req.user!.id;
    const src = loadRoutine(db, idParam(req.params.id), me);
    const id = db.transaction(() => {
      const id = Number(
        db
          .prepare('INSERT INTO routines (owner_id, name, description) VALUES (?, ?, ?)')
          .run(me, src.isOwner ? `${src.name} (copy)` : src.name, src.description).lastInsertRowid,
      );
      saveTree(
        db,
        id,
        src.days.map((d) => ({ name: d.name, exercises: d.exercises.map(({ id: _id, ...e }) => e) })),
      );
      return id;
    })();
    res.status(201).json(loadRoutine(db, id, me));
  });

  return r;
}
