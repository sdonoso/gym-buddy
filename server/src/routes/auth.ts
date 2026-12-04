import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import type { DB } from '../db.js';
import { HttpError, requireAuth, signToken, type AuthUser } from '../auth.js';
import { noopEvents, parse, type Events } from '../util.js';

const credentials = z.object({
  username: z
    .string()
    .trim()
    .min(3)
    .max(30)
    .regex(/^[a-zA-Z0-9_.-]+$/, 'letters, numbers, _ . - only'),
  password: z.string().min(6).max(100),
});
const language = z.enum(['en', 'es']);
const registerSchema = credentials.extend({
  displayName: z.string().trim().min(1).max(40).optional(),
  language: language.optional(),
  /** A crew's invite code. Required when sign-up is invite-only; the new user joins that crew. */
  inviteCode: z.string().trim().toUpperCase().optional(),
});
const updateMeSchema = z.object({
  displayName: z.string().trim().min(1).max(40).optional(),
  /** null = follow the phone's language */
  language: language.nullable().optional(),
});

type UserRow = {
  id: number;
  username: string;
  display_name: string;
  password_hash: string;
  language: string | null;
};
const toAuthUser = (u: UserRow): AuthUser => ({ id: u.id, username: u.username, displayName: u.display_name });
/** What the app gets about the signed-in user (the token only carries the AuthUser part). */
const toMe = (u: UserRow) => ({ ...toAuthUser(u), language: u.language });

export interface SignupPolicy {
  /** Sign-up needs a crew invite code (except the very first account, the owner's). */
  inviteOnly: boolean;
  /** Server-wide code for people who train alone: lets them sign up without joining any crew. */
  soloCode?: string;
}

export function authRoutes(db: DB, policy: SignupPolicy = { inviteOnly: false }, events: Events = noopEvents) {
  const r = Router();

  r.post('/register', (req, res) => {
    const body = parse(registerSchema, req.body);
    let crewId: number | null = null;
    const solo = !!policy.soloCode && body.inviteCode === policy.soloCode.trim().toUpperCase();
    if (solo) {
      // Signs up on their own; can still join a crew later from the Crew tab.
    } else if (body.inviteCode) {
      const crew = db.prepare('SELECT id FROM crews WHERE invite_code = ?').get(body.inviteCode) as
        { id: number } | undefined;
      if (!crew) throw new HttpError(400, 'No crew with that invite code', 'invite_invalid');
      crewId = crew.id;
    } else if (policy.inviteOnly && db.prepare('SELECT 1 FROM users LIMIT 1').get()) {
      throw new HttpError(403, 'Sign-up needs an invite code from a crew', 'invite_required');
    }
    const exists = db.prepare('SELECT 1 FROM users WHERE username = ?').get(body.username);
    if (exists) throw new HttpError(409, 'Username already taken', 'username_taken');
    const hash = bcrypt.hashSync(body.password, 10);
    const info = db
      .prepare('INSERT INTO users (username, display_name, password_hash, language) VALUES (?, ?, ?, ?)')
      .run(body.username, body.displayName || body.username, hash, body.language ?? null);
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid) as UserRow;
    if (crewId !== null) {
      db.prepare('INSERT INTO crew_members (crew_id, user_id) VALUES (?, ?)').run(crewId, user.id);
      events.membershipChanged(user.id, crewId, true);
    }
    res.status(201).json({ token: signToken(toAuthUser(user)), user: toMe(user) });
  });

  r.post('/login', (req, res) => {
    const body = parse(credentials, req.body);
    const user = db.prepare('SELECT * FROM users WHERE username = ?').get(body.username) as UserRow | undefined;
    if (!user || !bcrypt.compareSync(body.password, user.password_hash)) {
      throw new HttpError(401, 'Wrong username or password', 'wrong_credentials');
    }
    res.json({ token: signToken(toAuthUser(user)), user: toMe(user) });
  });

  const loadMe = (id: number) => {
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as UserRow | undefined;
    if (!user) throw new HttpError(401, 'Not authenticated', 'not_authenticated');
    return user;
  };

  r.get('/me', requireAuth, (req, res) => res.json({ user: toMe(loadMe(req.user!.id)) }));

  r.patch('/me', requireAuth, (req, res) => {
    const body = parse(updateMeSchema, req.body);
    const me = loadMe(req.user!.id);
    db.prepare('UPDATE users SET display_name = ?, language = ? WHERE id = ?').run(
      body.displayName ?? me.display_name,
      body.language === undefined ? me.language : body.language,
      me.id,
    );
    const user = loadMe(me.id);
    // The display name lives in the token too, so hand out a fresh one.
    res.json({ token: signToken(toAuthUser(user)), user: toMe(user) });
  });

  return r;
}
