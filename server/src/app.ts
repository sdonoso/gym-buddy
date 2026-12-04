import express, { type NextFunction, type Request, type Response } from 'express';
import cors from 'cors';
import type { DB } from './db.js';
import { HttpError, requireAuth } from './auth.js';
import { authRoutes, type SignupPolicy } from './routes/auth.js';
import { routineRoutes } from './routes/routines.js';
import { crewRoutes } from './routes/crews.js';
import { sessionRoutes, setRoutes } from './routes/sessions.js';
import { exerciseRoutes } from './routes/exercises.js';
import { createPush, type PushService } from './push.js';
import { importRoutes, type RoutineReader } from './routes/import.js';
import { noopEvents, type Events } from './util.js';

export function createApp(
  db: DB,
  events: Events = noopEvents,
  push: PushService = createPush(db, { enabled: false }),
  /** Reads a routine out of free text; null when no AI key is set up (import is then off). */
  reader: RoutineReader | null = null,
  signup: SignupPolicy = { inviteOnly: false },
) {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '200kb' }));

  app.get('/api/health', (_req, res) => res.json({ ok: true }));
  app.use('/api/auth', authRoutes(db, signup, events));
  app.use('/api/routines/import', requireAuth, importRoutes(db, reader));
  app.use('/api/routines', requireAuth, routineRoutes(db));
  app.use('/api/crews', requireAuth, crewRoutes(db, events));
  app.use('/api/sessions', requireAuth, sessionRoutes(db, events));
  app.use('/api/sets', requireAuth, setRoutes(db, events));
  app.use('/api/exercises', requireAuth, exerciseRoutes(db));
  app.use('/api/push', requireAuth, push.routes());
  app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found', code: 'not_found' }));

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message, code: err.code });
    if (err instanceof SyntaxError) return res.status(400).json({ error: 'Invalid JSON', code: 'invalid_input' });
    console.error(err);
    res.status(500).json({ error: 'Something went wrong', code: 'server_error' });
  });

  return app;
}
