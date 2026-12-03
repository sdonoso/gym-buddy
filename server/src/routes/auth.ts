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
const registerSchema = credentials.extend({
  displayName: z.string().trim().min(1).max(40).optional(),
});

type UserRow = { id: number; username: string; display_name: string; password_hash: string };
const toAuthUser = (u: UserRow): AuthUser => ({ id: u.id, username: u.username, displayName: u.display_name });

export function authRoutes(db: DB) {
  const r = Router();

  r.post('/register', (req, res) => {
    const body = parse(registerSchema, req.body);
    const exists = db.prepare('SELECT 1 FROM users WHERE username = ?').get(body.username);
    if (exists) throw new HttpError(409, 'Username already taken');
    const hash = bcrypt.hashSync(body.password, 10);
    const info = db
      .prepare('INSERT INTO users (username, display_name, password_hash) VALUES (?, ?, ?)')
      .run(body.username, body.displayName || body.username, hash);
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid) as UserRow;
    const authUser = toAuthUser(user);
    res.status(201).json({ token: signToken(authUser), user: authUser });
  });

  r.post('/login', (req, res) => {
    const body = parse(credentials, req.body);
    const user = db.prepare('SELECT * FROM users WHERE username = ?').get(body.username) as UserRow | undefined;
    if (!user || !bcrypt.compareSync(body.password, user.password_hash)) {
      throw new HttpError(401, 'Wrong username or password');
    }
    const authUser = toAuthUser(user);
    res.json({ token: signToken(authUser), user: authUser });
  });

  r.get('/me', requireAuth, (req, res) => res.json({ user: req.user }));

  return r;
}
