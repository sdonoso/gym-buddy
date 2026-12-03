import { Router } from 'express';
import { z } from 'zod';
import type { DB } from '../db.js';
import { parse } from '../util.js';

/** Epley estimated one-rep max. */
export const est1RM = (weight: number, reps: number) => (reps <= 1 ? weight : weight * (1 + reps / 30));

export function exerciseRoutes(db: DB) {
  const r = Router();

  /** Every exercise I've logged at least one set of, most recent first. */
  r.get('/', (req, res) => {
    const rows = db
      .prepare(
        `SELECT se.name AS name, COUNT(DISTINCT s.id) AS sessions, MAX(l.weight) AS best_weight, MAX(l.reps) AS best_reps,
           MAX(s.started_at) AS last_at,
           (SELECT x.unit FROM session_exercises x JOIN workout_sessions xs ON xs.id = x.session_id
            WHERE xs.user_id = s.user_id AND x.name = se.name COLLATE NOCASE ORDER BY xs.started_at DESC LIMIT 1) AS unit
         FROM set_logs l JOIN session_exercises se ON se.id = l.session_exercise_id
         JOIN workout_sessions s ON s.id = se.session_id
         WHERE s.user_id = ? AND s.finished_at IS NOT NULL
         GROUP BY se.name COLLATE NOCASE ORDER BY last_at DESC`,
      )
      .all(req.user!.id) as {
      name: string;
      sessions: number;
      best_weight: number;
      best_reps: number;
      last_at: string;
      unit: 'reps' | 'seconds';
    }[];
    res.json(
      rows.map((x) => ({
        name: x.name,
        sessions: x.sessions,
        bestWeight: x.best_weight,
        bestReps: x.best_reps,
        unit: x.unit,
        lastAt: x.last_at,
      })),
    );
  });

  /** Per-workout progress for one exercise (oldest → newest). */
  r.get('/progress', (req, res) => {
    const { name } = parse(z.object({ name: z.string().min(1).max(80) }), req.query);
    const rows = db
      .prepare(
        `SELECT s.id AS session_id, s.started_at, s.day_name, se.unit, l.reps, l.weight
         FROM set_logs l JOIN session_exercises se ON se.id = l.session_exercise_id
         JOIN workout_sessions s ON s.id = se.session_id
         WHERE s.user_id = ? AND s.finished_at IS NOT NULL AND se.name = ? COLLATE NOCASE
         ORDER BY s.started_at, l.set_number`,
      )
      .all(req.user!.id, name) as {
      session_id: number;
      started_at: string;
      day_name: string;
      unit: 'reps' | 'seconds';
      reps: number;
      weight: number;
    }[];

    const bySession = new Map<
      number,
      {
        sessionId: number;
        date: string;
        dayName: string;
        unit: 'reps' | 'seconds';
        sets: { reps: number; weight: number }[];
      }
    >();
    for (const row of rows) {
      if (!bySession.has(row.session_id)) {
        bySession.set(row.session_id, {
          sessionId: row.session_id,
          date: row.started_at,
          dayName: row.day_name,
          unit: row.unit,
          sets: [],
        });
      }
      bySession.get(row.session_id)!.sets.push({ reps: row.reps, weight: row.weight });
    }
    res.json(
      [...bySession.values()].map((p) => {
        const top = p.sets.reduce((a, b) =>
          b.weight > a.weight || (b.weight === a.weight && b.reps > a.reps) ? b : a,
        );
        return {
          ...p,
          topWeight: top.weight,
          topReps: top.reps,
          est1RM:
            p.unit === 'reps' ? Math.round(Math.max(...p.sets.map((s) => est1RM(s.weight, s.reps))) * 10) / 10 : 0,
          // Seconds held are not reps: no volume for timed exercises.
          volume: p.unit === 'reps' ? p.sets.reduce((a, s) => a + s.reps * s.weight, 0) : 0,
          totalReps: p.sets.reduce((a, s) => a + s.reps, 0),
        };
      }),
    );
  });

  return r;
}
