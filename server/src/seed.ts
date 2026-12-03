/**
 * Demo data for local development: `npm run seed`
 * Creates users ana / bob (password: demo123), a shared crew and a 2-day routine.
 */
import bcrypt from 'bcryptjs';
import { openDb } from './db.js';
import type { DayExerciseRow } from './rows.js';

const db = openDb();
const hash = bcrypt.hashSync('demo123', 10);
const upsertUser = (username: string, name: string) => {
  db.prepare('INSERT OR IGNORE INTO users (username, display_name, password_hash) VALUES (?, ?, ?)').run(
    username,
    name,
    hash,
  );
  return (db.prepare('SELECT id FROM users WHERE username = ?').get(username) as { id: number }).id;
};

const ana = upsertUser('ana', 'Ana');
const bob = upsertUser('bob', 'Bob');

let crew = db.prepare("SELECT id FROM crews WHERE invite_code = 'DEMO42'").get() as { id: number } | undefined;
if (!crew) {
  const id = db
    .prepare("INSERT INTO crews (name, invite_code, owner_id) VALUES ('Morning lifters', 'DEMO42', ?)")
    .run(ana).lastInsertRowid;
  crew = { id: Number(id) };
}
for (const u of [ana, bob])
  db.prepare('INSERT OR IGNORE INTO crew_members (crew_id, user_id) VALUES (?, ?)').run(crew.id, u);

if (!db.prepare('SELECT 1 FROM routines WHERE owner_id = ?').get(ana)) {
  const rid = db
    .prepare(
      "INSERT INTO routines (owner_id, crew_id, name, description) VALUES (?, ?, 'Strength 2-day', 'Demo routine')",
    )
    .run(ana, crew.id).lastInsertRowid;
  // [name, machine, sets, reps min, reps max, kg, rest, unit, superset with next]
  type Ex = [string, string, number, number, number, number, number, ('reps' | 'seconds')?, boolean?];
  const days: [string, Ex[]][] = [
    [
      'Day 1 – Legs',
      [
        ['Back squat', 'Squat rack 2', 4, 8, 8, 60, 120],
        ['Leg press', 'Leg press #1', 3, 10, 12, 120, 90],
        ['Leg curl', 'Leg curl machine', 3, 10, 12, 35, 60],
      ],
    ],
    [
      'Day 2 – Full body',
      [
        ['Bench press', 'Bench 3', 4, 6, 8, 50, 120],
        ['Lat pulldown', 'Cable station A', 3, 8, 12, 45, 0, 'reps', true],
        ['Shoulder press', 'Dumbbell area', 3, 8, 12, 14, 90],
        ['Plank', '', 3, 30, 45, 0, 60, 'seconds'],
      ],
    ],
  ];
  days.forEach(([name, exercises], i) => {
    const did = db
      .prepare('INSERT INTO routine_days (routine_id, position, name) VALUES (?, ?, ?)')
      .run(rid, i, name).lastInsertRowid;
    exercises.forEach(([n, m, sets, min, max, w, rest, unit = 'reps', superset = false], j) =>
      db
        .prepare(
          `INSERT INTO day_exercises (day_id, position, name, machine, sets, reps_min, reps_max, unit, target_weight,
             rest_seconds, superset_with_next)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(did, j, n, m, sets, min, max, unit, w, rest, superset ? 1 : 0),
    );
  });
}
// Six weeks of finished "Day 1 – Legs" workouts for Ana, so History and Progress charts have data.
if (!db.prepare('SELECT 1 FROM workout_sessions WHERE user_id = ? AND finished_at IS NOT NULL').get(ana)) {
  const routine = db.prepare('SELECT id, name FROM routines WHERE owner_id = ? ORDER BY id LIMIT 1').get(ana) as {
    id: number;
    name: string;
  };
  const day = db
    .prepare('SELECT id, name FROM routine_days WHERE routine_id = ? ORDER BY position LIMIT 1')
    .get(routine.id) as { id: number; name: string };
  const exercises = db
    .prepare('SELECT * FROM day_exercises WHERE day_id = ? ORDER BY position')
    .all(day.id) as DayExerciseRow[];
  const bumps = [0, 2.5, 2.5, 5, 7.5, 10]; // progressive overload, with a plateau week
  db.transaction(() => {
    bumps.forEach((bump, week) => {
      const start = new Date(Date.now() - (6 - week) * 7 * 864e5 - 3 * 864e5);
      start.setHours(7, 30, 0, 0);
      let t = start.getTime();
      const sid = db
        .prepare(
          `INSERT INTO workout_sessions (user_id, routine_id, day_id, routine_name, day_name, started_at, finished_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(ana, routine.id, day.id, routine.name, day.name, start.toISOString(), start.toISOString()).lastInsertRowid;
      exercises.forEach((e, i) => {
        const seId = db
          .prepare(
            `INSERT INTO session_exercises (session_id, position, name, machine, target_sets, reps_min, reps_max,
               target_weight, rest_seconds)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(
            sid,
            i,
            e.name,
            e.machine,
            e.sets,
            e.reps_min,
            e.reps_max,
            e.target_weight,
            e.rest_seconds,
          ).lastInsertRowid;
        for (let set = 1; set <= e.sets; set++) {
          t += 60_000 + e.rest_seconds * 1000;
          const weight = e.target_weight + bump * (i === 1 ? 2 : 1);
          const reps = e.reps_max - (set === e.sets && week % 2 ? 1 : 0);
          const rest = set < e.sets ? e.rest_seconds + ((week * 7 + set * 13) % 30) - 10 : null;
          db.prepare(
            'INSERT INTO set_logs (session_exercise_id, set_number, reps, weight, rest_seconds, completed_at) VALUES (?, ?, ?, ?, ?, ?)',
          ).run(seId, set, reps, weight, rest, new Date(t).toISOString());
        }
      });
      db.prepare('UPDATE workout_sessions SET finished_at = ? WHERE id = ?').run(
        new Date(t + 120_000).toISOString(),
        sid,
      );
    });
  })();
}

console.log('Seeded: users ana / bob (password demo123), crew code DEMO42, 6 weeks of history for ana');
