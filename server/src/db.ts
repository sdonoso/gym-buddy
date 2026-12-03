import Database from 'better-sqlite3';

export type DB = Database.Database;

/**
 * Versioned migrations. Append new entries; never edit an applied one.
 */
const migrations: string[] = [
  /* 1 — initial schema */ `
  CREATE TABLE users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    display_name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  );

  CREATE TABLE crews (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    invite_code TEXT NOT NULL UNIQUE,
    owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  );

  CREATE TABLE crew_members (
    crew_id INTEGER NOT NULL REFERENCES crews(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    joined_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    PRIMARY KEY (crew_id, user_id)
  );

  CREATE TABLE routines (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    crew_id INTEGER REFERENCES crews(id) ON DELETE SET NULL,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  );

  CREATE TABLE routine_days (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    routine_id INTEGER NOT NULL REFERENCES routines(id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    name TEXT NOT NULL
  );

  CREATE TABLE day_exercises (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    day_id INTEGER NOT NULL REFERENCES routine_days(id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    name TEXT NOT NULL,
    machine TEXT NOT NULL DEFAULT '',
    sets INTEGER NOT NULL DEFAULT 3,
    target_reps INTEGER NOT NULL DEFAULT 10,
    target_weight REAL NOT NULL DEFAULT 0,
    rest_seconds INTEGER NOT NULL DEFAULT 90,
    notes TEXT NOT NULL DEFAULT ''
  );

  CREATE TABLE workout_sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    routine_id INTEGER REFERENCES routines(id) ON DELETE SET NULL,
    day_id INTEGER REFERENCES routine_days(id) ON DELETE SET NULL,
    routine_name TEXT NOT NULL,
    day_name TEXT NOT NULL,
    started_at TEXT NOT NULL,
    finished_at TEXT,
    current_exercise_id INTEGER,
    rest_ends_at TEXT,
    notes TEXT NOT NULL DEFAULT ''
  );
  CREATE INDEX idx_sessions_user ON workout_sessions(user_id, started_at);

  CREATE TABLE session_exercises (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id INTEGER NOT NULL REFERENCES workout_sessions(id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    name TEXT NOT NULL,
    machine TEXT NOT NULL DEFAULT '',
    target_sets INTEGER NOT NULL,
    target_reps INTEGER NOT NULL,
    target_weight REAL NOT NULL,
    rest_seconds INTEGER NOT NULL
  );

  CREATE TABLE set_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_exercise_id INTEGER NOT NULL REFERENCES session_exercises(id) ON DELETE CASCADE,
    set_number INTEGER NOT NULL,
    reps INTEGER NOT NULL,
    weight REAL NOT NULL,
    rest_seconds INTEGER,
    completed_at TEXT NOT NULL
  );
  `,
  /* 2 — web push subscriptions (rest-over alerts on a locked phone) */ `
  CREATE TABLE push_subscriptions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    endpoint TEXT NOT NULL UNIQUE,
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  );
  `,
  /* 3 — "train together": a session can be started by joining a partner's session */ `
  ALTER TABLE workout_sessions ADD COLUMN joined_from_session_id INTEGER REFERENCES workout_sessions(id) ON DELETE SET NULL;
  CREATE INDEX idx_sessions_joined ON workout_sessions(joined_from_session_id);
  `,
  /* 4 — app language per user ('en' | 'es'); NULL means "follow the phone" */ `
  ALTER TABLE users ADD COLUMN language TEXT;
  `,
  /* 5 — rep ranges, timed exercises, supersets; workouts keep the routine's notes */ `
  ALTER TABLE day_exercises RENAME COLUMN target_reps TO reps_min;
  ALTER TABLE day_exercises ADD COLUMN reps_max INTEGER NOT NULL DEFAULT 0;
  UPDATE day_exercises SET reps_max = reps_min;
  ALTER TABLE day_exercises ADD COLUMN unit TEXT NOT NULL DEFAULT 'reps';
  ALTER TABLE day_exercises ADD COLUMN superset_with_next INTEGER NOT NULL DEFAULT 0;

  ALTER TABLE session_exercises RENAME COLUMN target_reps TO reps_min;
  ALTER TABLE session_exercises ADD COLUMN reps_max INTEGER NOT NULL DEFAULT 0;
  UPDATE session_exercises SET reps_max = reps_min;
  ALTER TABLE session_exercises ADD COLUMN unit TEXT NOT NULL DEFAULT 'reps';
  ALTER TABLE session_exercises ADD COLUMN superset_with_next INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE session_exercises ADD COLUMN notes TEXT NOT NULL DEFAULT '';
  `,
  /* 6 — how many routines each user imported from text per day (the AI call costs money) */ `
  CREATE TABLE import_usage (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    day TEXT NOT NULL,
    count INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (user_id, day)
  );
  `,
];

export function openDb(path = process.env.DB_PATH ?? './gym-buddy.db'): DB {
  const db = new Database(path);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  migrate(db);
  return db;
}

function migrate(db: DB) {
  const current = db.pragma('user_version', { simple: true }) as number;
  for (let v = current; v < migrations.length; v++) {
    db.transaction(() => {
      db.exec(migrations[v]);
      db.pragma(`user_version = ${v + 1}`);
    })();
  }
}
