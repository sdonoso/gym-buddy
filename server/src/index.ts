import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { openDb } from './db.js';
import { createApp } from './app.js';
import { attachRealtime } from './realtime.js';
import type { Events } from './util.js';

// PORT is honored only in production (hosting platforms set it); in dev the API stays on 4000
// so it never collides with the Vite dev server, which proxies /api to it.
const port = Number(
  process.env.API_PORT ?? (process.env.NODE_ENV === 'production' ? process.env.PORT : undefined) ?? 4000,
);
const db = openDb();

// Events are wired after the HTTP server exists; app holds a forwarding proxy.
let realtime: Events | null = null;
const app = createApp(db, {
  presenceChanged: (u) => realtime?.presenceChanged(u),
  membershipChanged: (u, c, j) => realtime?.membershipChanged(u, c, j),
});

// In production, serve the built web app from the same origin.
const webDist = join(dirname(fileURLToPath(import.meta.url)), '../../web/dist');
if (existsSync(webDist)) {
  app.use(express.static(webDist));
  app.get(/^(?!\/api|\/socket\.io).*/, (_req, res) => res.sendFile(join(webDist, 'index.html')));
}

const server = createServer(app);
realtime = attachRealtime(server, db);
server.listen(port, () => console.log(`Gym Buddy API on http://localhost:${port}`));
