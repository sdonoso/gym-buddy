import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { openDb } from './db.js';
import { createApp } from './app.js';
import { attachRealtime } from './realtime.js';
import type { Events } from './util.js';
import { createPush } from './push.js';
import { claudeReader } from './routes/import.js';

// PORT is honored only in production (hosting platforms set it); in dev the API stays on 4000
// so it never collides with the Vite dev server, which proxies /api to it.
const port = Number(
  process.env.API_PORT ?? (process.env.NODE_ENV === 'production' ? process.env.PORT : undefined) ?? 4000,
);
if (process.env.NODE_ENV === 'production' && (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32)) {
  console.error('JWT_SECRET must be set to a random string of at least 32 characters in production.');
  process.exit(1);
}

const db = openDb();

// Events are wired after the HTTP server exists; app holds a forwarding proxy.
let realtime: Events | null = null;
const push = createPush(db);
const app = createApp(
  db,
  {
    presenceChanged: (u) => {
      realtime?.presenceChanged(u);
      push.reschedule(u); // rest timer may have started, changed or stopped
    },
    membershipChanged: (u, c, j) => realtime?.membershipChanged(u, c, j),
  },
  push,
  // Import from text is on only when an Anthropic API key is configured.
  process.env.ANTHROPIC_API_KEY ? claudeReader() : null,
  // Invite-only unless SIGNUP=open: new accounts need a crew's invite code (the first account does not).
  // SIGNUP_CODE lets people who train alone sign up without joining a crew.
  { inviteOnly: process.env.SIGNUP !== 'open', soloCode: process.env.SIGNUP_CODE || undefined },
);

// In production, serve the built web app from the same origin.
const webDist = join(dirname(fileURLToPath(import.meta.url)), '../../web/dist');
if (existsSync(webDist)) {
  app.use(
    express.static(webDist, {
      setHeaders(res, path) {
        if (path.includes(`${join('dist', 'assets')}`))
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        else res.setHeader('Cache-Control', 'no-cache'); // index.html, sw.js, manifest: always revalidate
      },
    }),
  );
  app.get(/^(?!\/api|\/socket\.io).*/, (_req, res) => res.sendFile(join(webDist, 'index.html')));
}

const server = createServer(app);
realtime = attachRealtime(server, db);
server.listen(port, () => console.log(`Gym Buddy API on http://localhost:${port}`));
