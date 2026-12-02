# 🏋️ Gym Buddy

Simple, mobile-first gym routine tracker for training **together**.

- Routines with multiple days (Day 1 – Legs, Day 2 – Full body…), each exercise with machine, sets, reps, weight and rest.
- Run a workout: log each set, a **rest timer** starts automatically and the real rest time is saved.
- Full **history** of every session: reps, weights, rest, duration, volume. "Last time" shown while training.
- **Crews**: share routines with your training partners and see **live** which exercise and machine each of them is on.

See [docs/PLAN.md](docs/PLAN.md) for the architecture and [docs/BACKLOG.md](docs/BACKLOG.md) for the stories.

## Run locally

```bash
npm install
npm run seed     # optional demo data: users ana / bob, password demo123, crew code DEMO42
npm run dev      # API on :4000, web on http://localhost:5173
```

Open http://localhost:5173. To try it on your phone, connect it to the same Wi-Fi and open the "Network" URL Vite prints.
To see sharing in action, log in as `ana` in one browser and `bob` in another (or a private window).

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | API (tsx watch) + web (Vite) with proxy |
| `npm test` | API integration tests (Vitest + Supertest, in-memory SQLite) |
| `npm run typecheck` | TypeScript checks for server and web |
| `npm run build && npm start` | Production build; the API also serves the web app on `PORT` |

## Configuration (`server/.env.example`)

- `JWT_SECRET` – **set this in production**
- `DB_PATH` – SQLite file path (default `./gym-buddy.db`)
- `API_PORT` / `PORT` – API port (dev: 4000; production uses `PORT`)

## Structure

```
server/  Express + Socket.IO + SQLite
  src/db.ts          schema & migrations
  src/routes/        auth, routines, crews, sessions (+ sets)
  src/presence.ts    "what is my partner doing" snapshot
  src/realtime.ts    socket rooms per crew, pushes presence
web/     React + Vite SPA
  src/pages/         Workout, Routines, RoutineEditor, Crew, History, HistoryDetail
  src/state.tsx      auth + live presence contexts
```
