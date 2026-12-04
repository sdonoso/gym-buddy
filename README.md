# Gym Buddy

Simple, mobile-first gym routine tracker for training **together**.

- Routines with multiple days (Day 1 – Legs, Day 2 – Full body…), each exercise with machine, sets, reps, weight and rest.
- Run a workout: log each set, a **rest timer** starts automatically and the real rest time is saved.
- Full **history** of every session: reps, weights, rest, duration, volume. "Last time" shown while training.
- **Crews**: share routines with your training partners and see **live** which exercise and machine each of them is on.
- **Train together**: join a partner's workout in one tap; see when they're resting so you can alternate on the same machine.
- **Progress** per exercise: top-set weight and volume charts, estimated 1RM, every past set.
- **Installable** (PWA) with **rest-over notifications** even when the phone is locked.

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

| Command                      | What it does                                                 |
| ---------------------------- | ------------------------------------------------------------ |
| `npm run dev`                | API (tsx watch) + web (Vite) with proxy                      |
| `npm test`                   | API integration tests (Vitest + Supertest, in-memory SQLite) |
| `npm run seed`               | Demo users, crew and 6 weeks of history                      |
| `npm run typecheck`          | TypeScript checks for server and web                         |
| `npm run build && npm start` | Production build; the API also serves the web app on `PORT`  |

## Install on your phone

- **Android (Chrome):** menu ⋮ → _Install app_.
- **iPhone (Safari):** Share → _Add to Home Screen_. Open it from the Home Screen icon, then turn on **Crew → Settings → Rest alerts** (iOS only allows notifications for Home Screen apps).

Notifications and installing need **HTTPS**, so they work on the deployed app, not on the `http://192.168…` dev URL.

## Deploy (Fly.io)

One small always-on machine (shared CPU, 256 MB) with a 1 GB volume for the SQLite file — Fly's smallest size; check their pricing page for the current cost.

```bash
brew install flyctl && fly auth login
fly launch --no-deploy --copy-config      # pick a unique app name; keeps fly.toml
fly volumes create gym_buddy_data --size 1
fly secrets set JWT_SECRET=$(openssl rand -hex 32)
npx web-push generate-vapid-keys          # then:
fly secrets set VAPID_PUBLIC_KEY=... VAPID_PRIVATE_KEY=... VAPID_SUBJECT=mailto:you@example.com
fly secrets set ANTHROPIC_API_KEY=...       # optional: import routines from text
fly deploy
```

Run exactly **one** machine: SQLite, the live-status sockets and the rest-alert timers all live in that one process.
Back up with `fly ssh sftp get /data/gym-buddy.db`.

Any Docker host works the same way: build the `Dockerfile`, mount a volume at `/data`, and set the same secrets.

## Configuration (`server/.env.example`)

- `JWT_SECRET` – **set this in production**
- `DB_PATH` – SQLite file path (default `./gym-buddy.db`)
- `API_PORT` / `PORT` – API port (dev: 4000; production uses `PORT`)
- `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` / `VAPID_SUBJECT` – Web Push keys for rest alerts (auto-generated in dev)
- `SIGNUP` – sign-up is invite-only by default (a crew invite code is needed; the first account is free to create). Set `open` to let anyone sign up
- `SIGNUP_CODE` – a code you give to people who train alone: they sign up without joining any crew (they can join one later)
- `ANTHROPIC_API_KEY` – turns on "Import from text" (a pasted routine is read by Claude and opened in the editor, unsaved). Without it the feature says it is not available. Each user can import 10 times a day.
- `IMPORT_MODEL` – Claude model for imports (default `claude-opus-5-5`)

## Structure

```
server/  Express + Socket.IO + SQLite
  src/db.ts          schema & migrations
  src/routes/        auth, routines, crews, sessions (+ sets)
  src/presence.ts    "what is my partner doing" snapshot
  src/realtime.ts    socket rooms per crew, pushes presence
  src/push.ts        Web Push subscriptions + server-side rest-over alerts
web/     React + Vite SPA
  src/pages/         Workout, Routines, RoutineEditor, Crew, History, HistoryDetail, Progress
  public/sw.js       service worker: offline shell + notifications
  src/state.tsx      auth + live presence contexts
```
