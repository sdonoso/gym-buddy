/**
 * Demo data for local development: `npm run seed`
 * Creates users ana / bob (password: demo123), a shared crew and a 2-day routine.
 */
import bcrypt from 'bcryptjs';
import { openDb } from './db.js';

const db = openDb();
const hash = bcrypt.hashSync('demo123', 10);
const upsertUser = (username: string, name: string) => {
  db.prepare('INSERT OR IGNORE INTO users (username, display_name, password_hash) VALUES (?, ?, ?)').run(username, name, hash);
  return (db.prepare('SELECT id FROM users WHERE username = ?').get(username) as { id: number }).id;
};

const ana = upsertUser('ana', 'Ana');
const bob = upsertUser('bob', 'Bob');

let crew = db.prepare("SELECT id FROM crews WHERE invite_code = 'DEMO42'").get() as { id: number } | undefined;
if (!crew) {
  const id = db.prepare("INSERT INTO crews (name, invite_code, owner_id) VALUES ('Morning lifters', 'DEMO42', ?)").run(ana).lastInsertRowid;
  crew = { id: Number(id) };
}
for (const u of [ana, bob]) db.prepare('INSERT OR IGNORE INTO crew_members (crew_id, user_id) VALUES (?, ?)').run(crew.id, u);

if (!db.prepare('SELECT 1 FROM routines WHERE owner_id = ?').get(ana)) {
  const rid = db
    .prepare("INSERT INTO routines (owner_id, crew_id, name, description) VALUES (?, ?, 'Strength 2-day', 'Demo routine')")
    .run(ana, crew.id).lastInsertRowid;
  const days: [string, [string, string, number, number, number, number][]][] = [
    ['Day 1 – Legs', [
      ['Back squat', 'Squat rack 2', 4, 8, 60, 120],
      ['Leg press', 'Leg press #1', 3, 12, 120, 90],
      ['Leg curl', 'Leg curl machine', 3, 12, 35, 60],
    ]],
    ['Day 2 – Full body', [
      ['Bench press', 'Bench 3', 4, 8, 50, 120],
      ['Lat pulldown', 'Cable station A', 3, 10, 45, 90],
      ['Shoulder press', 'Dumbbell area', 3, 10, 14, 75],
    ]],
  ];
  days.forEach(([name, exercises], i) => {
    const did = db.prepare('INSERT INTO routine_days (routine_id, position, name) VALUES (?, ?, ?)').run(rid, i, name).lastInsertRowid;
    exercises.forEach(([n, m, sets, reps, w, rest], j) =>
      db.prepare(
        `INSERT INTO day_exercises (day_id, position, name, machine, sets, target_reps, target_weight, rest_seconds)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(did, j, n, m, sets, reps, w, rest),
    );
  });
}
console.log('Seeded: users ana / bob (password demo123), crew code DEMO42');
