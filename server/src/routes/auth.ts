import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import type { DB } from '../db.js';
import { HttpError, requireAuth, signToken, type AuthUser } from '../auth.js';
import { parse } from '../util.js';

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

export function authRoutes(db: DB) {
  const r = Router();

  r.post('/register', (req, res) => {
    const body = parse(registerSchema, req.body);
    const exists = db.prepare('SELECT 1 FROM users WHERE username = ?').get(body.username);
    if (exists) throw new HttpError(409, 'Username already taken', 'username_taken');
    const hash = bcrypt.hashSync(body.password, 10);
    const info = db
      .prepare('INSERT INTO users (username, display_name, password_hash, language) VALUES (?, ?, ?, ?)')
      .run(body.username, body.displayName || body.username, hash, body.language ?? null);
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid) as UserRow;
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
