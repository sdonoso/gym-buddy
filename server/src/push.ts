import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { Router } from 'express';
import webpush from 'web-push';
import { z } from 'zod';
import type { DB } from './db.js';
import { parse } from './util.js';

/**
 * Web Push: tells the phone "rest is over" even when the screen is locked.
 * The server owns the timer (rest_ends_at), so it schedules the alert itself.
 */
export interface PushService {
  /** Re-plan the rest alert for a user after their workout changed. */
  reschedule(userId: number): void;
  routes(): Router;
  publicKey: string | null;
}

function loadVapidKeys(): { publicKey: string; privateKey: string } {
  const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY } = process.env;
  if (VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY) return { publicKey: VAPID_PUBLIC_KEY, privateKey: VAPID_PRIVATE_KEY };
  // Dev convenience: generate once and keep next to the database (git-ignored).
  const file = join(dirname(resolve(process.env.DB_PATH ?? './gym-buddy.db')), '.vapid.json');
  if (existsSync(file)) return JSON.parse(readFileSync(file, 'utf8'));
  const keys = webpush.generateVAPIDKeys();
  writeFileSync(file, JSON.stringify(keys), { mode: 0o600 });
  console.log(`Generated VAPID keys in ${file} (set VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY in production)`);
  return keys;
}

/** Notification text in the user's language (the app is English and Spanish). */
const TEXT = {
  en: {
    title: 'Rest is over',
    next: (what: string) => `Next: ${what}`,
    set: (n: number, of: number) => `set ${n}/${of}`,
    allDone: 'All sets done. Finish when ready.',
  },
  es: {
    title: 'Se acabó el descanso',
    next: (what: string) => `Sigue: ${what}`,
    set: (n: number, of: number) => `serie ${n}/${of}`,
    allDone: 'Todas las series listas. Termina cuando quieras.',
  },
};
type Lang = keyof typeof TEXT;

const subscriptionSchema = z.object({
  endpoint: z.string().url().max(1000),
  keys: z.object({ p256dh: z.string().min(1).max(200), auth: z.string().min(1).max(100) }),
});

export function createPush(db: DB, opts: { enabled?: boolean } = {}): PushService {
  const enabled = opts.enabled ?? true;
  let publicKey: string | null = null;
  if (enabled) {
    const keys = loadVapidKeys();
    webpush.setVapidDetails(process.env.VAPID_SUBJECT ?? 'mailto:admin@localhost', keys.publicKey, keys.privateKey);
    publicKey = keys.publicKey;
  }
  const timers = new Map<number, NodeJS.Timeout>();

  async function send(userId: number, payload: object) {
    const subs = db.prepare('SELECT * FROM push_subscriptions WHERE user_id = ?').all(userId) as {
      id: number;
      endpoint: string;
      p256dh: string;
      auth: string;
    }[];
    await Promise.all(
      subs.map((s) =>
        webpush
          .sendNotification(
            { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
            JSON.stringify(payload),
            {
              TTL: 60,
              urgency: 'high',
            },
          )
          .catch((err: { statusCode?: number }) => {
            // Subscription expired or revoked → forget it.
            if (err.statusCode === 404 || err.statusCode === 410) {
              db.prepare('DELETE FROM push_subscriptions WHERE id = ?').run(s.id);
            } else {
              console.warn('push failed', err.statusCode ?? err);
            }
          }),
      ),
    );
  }

  function langOf(userId: number): Lang {
    const row = db.prepare('SELECT language FROM users WHERE id = ?').get(userId) as
      { language: string | null } | undefined;
    return row?.language === 'es' ? 'es' : 'en';
  }

  function nextUpLabel(sessionId: number, currentExerciseId: number | null, lang: Lang) {
    const tx = TEXT[lang];
    const exs = db
      .prepare(
        `SELECT se.id, se.name, se.machine, se.target_sets,
           (SELECT COUNT(*) FROM set_logs l WHERE l.session_exercise_id = se.id) AS done
         FROM session_exercises se WHERE se.session_id = ? ORDER BY se.position`,
      )
      .all(sessionId) as { id: number; name: string; machine: string; target_sets: number; done: number }[];
    const cur = exs.find((e) => e.id === currentExerciseId);
    if (cur && cur.done < cur.target_sets) return `${cur.name} · ${tx.set(cur.done + 1, cur.target_sets)}`;
    const next = exs.find((e) => e.done < e.target_sets);
    return next ? `${next.name}${next.machine ? ` · ${next.machine}` : ''}` : null;
  }

  function reschedule(userId: number) {
    clearTimeout(timers.get(userId));
    timers.delete(userId);
    if (!enabled) return;
    const s = db
      .prepare(
        'SELECT id, rest_ends_at FROM workout_sessions WHERE user_id = ? AND finished_at IS NULL ORDER BY id DESC LIMIT 1',
      )
      .get(userId) as { id: number; rest_ends_at: string | null } | undefined;
    if (!s?.rest_ends_at) return;
    const delay = Date.parse(s.rest_ends_at) - Date.now();
    if (delay < -5000) return; // long past
    const restEndsAt = s.rest_ends_at;
    timers.set(
      userId,
      setTimeout(
        () => {
          timers.delete(userId);
          // Re-check: the user may have skipped or extended rest meanwhile.
          const now = db
            .prepare('SELECT rest_ends_at, current_exercise_id FROM workout_sessions WHERE id = ?')
            .get(s.id) as { rest_ends_at: string | null; current_exercise_id: number | null } | undefined;
          if (!now || now.rest_ends_at !== restEndsAt) return;
          const tx = TEXT[langOf(userId)];
          const next = nextUpLabel(s.id, now.current_exercise_id, langOf(userId));
          void send(userId, {
            type: 'rest-over',
            title: tx.title,
            body: next ? tx.next(next) : tx.allDone,
            tag: `rest-${s.id}`,
          });
        },
        Math.max(0, delay),
      ),
    );
  }

  // After a restart, re-arm alerts for workouts that are mid-rest.
  if (enabled) {
    const resting = db
      .prepare('SELECT DISTINCT user_id FROM workout_sessions WHERE finished_at IS NULL AND rest_ends_at IS NOT NULL')
      .all() as { user_id: number }[];
    resting.forEach((r) => reschedule(r.user_id));
  }

  function routes() {
    const r = Router();
    r.get('/key', (_req, res) => res.json({ publicKey }));
    r.post('/subscribe', (req, res) => {
      const sub = parse(subscriptionSchema, req.body);
      db.prepare(
        `INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth) VALUES (?, ?, ?, ?)
         ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth`,
      ).run(req.user!.id, sub.endpoint, sub.keys.p256dh, sub.keys.auth);
      res.status(201).json({ ok: true });
    });
    r.post('/unsubscribe', (req, res) => {
      const { endpoint } = parse(z.object({ endpoint: z.string().max(1000) }), req.body);
      db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ? AND user_id = ?').run(endpoint, req.user!.id);
      res.status(204).end();
    });
    return r;
  }

  return { reschedule, routes, publicKey };
}
