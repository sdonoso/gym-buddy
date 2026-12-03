# Gym Buddy — Product & Technical Plan

## 1. What you asked for (requirements, organized)

### Functional requirements

| #   | Requirement                          | Notes                                                                                                                    |
| --- | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| R1  | **Routines with multiple days**      | A routine (e.g. "Hypertrophy 4-day") contains ordered days: Day 1 – Legs, Day 2 – Full body…                             |
| R2  | **Exercises per day with targets**   | Each exercise: name, machine/station, sets, target reps, **target weight**, rest time, notes.                            |
| R3  | **Run a training session**           | Pick a routine day → "Start workout" → log each set (reps + weight actually done).                                       |
| R4  | **Mark set done → rest timer**       | Marking a set starts a countdown with the exercise's rest time. Vibrate/beep when it ends. Actual rest is recorded.      |
| R5  | **Save the full session**            | On finish, the whole session (exercises, sets, reps, weights, rest, duration) is saved.                                  |
| R6  | **History**                          | List of past sessions + detail view (what you did: reps, weights, rest), and per-exercise progress.                      |
| R7  | **Share routines with other people** | Training partners can see and use your routine.                                                                          |
| R8  | **Live "where is my partner"**       | Partners see in real time which routine/day you're doing, **which exercise and which machine** you're on, and which set. |

### Non-functional requirements

- **Simple** — few screens, big buttons, usable with one hand between sets.
- **Mobile-first web app** (installable PWA later), works on any phone without app stores.
- **Real-time** updates for sharing (seconds, not minutes).
- **Resilient** — an in-progress workout must survive page reloads / phone locking.

## 2. Key product decisions

1. **"Crew" = sharing unit.** Instead of sharing one-by-one, users create a _Crew_ (training group) and invite partners with a 6-character code. Everything shared happens inside a crew. This scales from 2 people to a whole group with one concept.
2. **Routines are shared to a crew** (toggle per routine). Crew members can view it, start a workout from it, or copy it to their own routines.
3. **Live presence is automatic.** When you start a workout, your crew sees a live card: _"Ana · Day 1 – Legs · Leg Press (Machine #3) · set 2/4 · resting 0:45"_.
4. **Sessions snapshot the routine.** A session copies the exercise list at start time, so editing a routine later never corrupts history.
5. **Rest recorded = real elapsed time** between finishing a set and starting the next set (or skipping the timer), not just the planned value.

## 3. Architecture

```
┌──────────────────────────┐        HTTPS (REST /api)        ┌───────────────────────────┐
│  Web app (React + Vite)  │  ─────────────────────────────▶ │  API server (Node/Express)│
│  mobile-first SPA / PWA  │  ◀──── WebSocket (Socket.IO) ── │  + Socket.IO realtime      │
└──────────────────────────┘        crew rooms, presence     └─────────────┬─────────────┘
                                                                           │
                                                                    SQLite (better-sqlite3)
```

| Layer    | Choice                                          | Why                                                                                              |
| -------- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Language | **TypeScript** end-to-end                       | Shared types, fewer bugs.                                                                        |
| Frontend | **React 18 + Vite + React Router**              | Fast dev, simple SPA, easy to make a PWA.                                                        |
| Styling  | Plain CSS with variables (dark, high contrast)  | No dependency, big touch targets.                                                                |
| Backend  | **Express + zod validation**                    | Simple, well known; zod validates every input.                                                   |
| Realtime | **Socket.IO** rooms per crew                    | Reconnects automatically, works behind proxies.                                                  |
| DB       | **SQLite (better-sqlite3)** with SQL migrations | Zero-setup, one file, great for this scale; can move to Postgres later without changing the API. |
| Auth     | Username + password (bcrypt) → **JWT**          | Needed to know _who_ is sharing.                                                                 |
| Tests    | **Vitest + Supertest** (API)                    | Fast integration tests on real SQLite in-memory DB.                                              |
| Repo     | npm **workspaces** monorepo: `server/`, `web/`  | One `npm run dev` starts everything.                                                             |

### Data model

```
users(id, username, display_name, password_hash, created_at)

routines(id, owner_id→users, name, description, crew_id→crews NULL, created_at, updated_at)
routine_days(id, routine_id, position, name)
day_exercises(id, day_id, position, name, machine, sets, target_reps, target_weight, rest_seconds, notes)

crews(id, name, invite_code UNIQUE, owner_id, created_at)
crew_members(crew_id, user_id, joined_at)        -- PK(crew_id, user_id)

workout_sessions(id, user_id, routine_id NULL, day_id NULL, routine_name, day_name,
                 started_at, finished_at NULL, current_exercise_id NULL, notes)
session_exercises(id, session_id, position, name, machine, target_sets, target_reps,
                  target_weight, rest_seconds)            -- snapshot of the routine day
set_logs(id, session_exercise_id, set_number, reps, weight, rest_seconds NULL, completed_at)
```

### REST API (v1)

```
POST /api/auth/register | /api/auth/login        GET /api/me
GET/POST /api/routines            GET/PUT/DELETE /api/routines/:id   (PUT = full tree: days + exercises)
POST /api/routines/:id/copy
GET/POST /api/crews               POST /api/crews/join {code}   GET /api/crews/:id   DELETE /api/crews/:id/members/me
POST /api/sessions {dayId}        GET /api/sessions (history)    GET /api/sessions/active
GET  /api/sessions/:id            PATCH /api/sessions/:id {currentExerciseId}
POST /api/sessions/:id/sets       PATCH /api/sets/:id {reps,weight,restSeconds}   DELETE /api/sets/:id
POST /api/sessions/:id/finish     DELETE /api/sessions/:id (discard)
GET  /api/exercises/:name/history (progress per exercise)
```

### Realtime events (Socket.IO, authenticated with the JWT)

- Client joins room `crew:<id>` for each of its crews.
- Server emits `presence:update` `{userId, displayName, sessionId, routineName, dayName, exercise:{name,machine}, setsDone, setsTotal, restingUntil|null, startedAt}` whenever a member's active session changes, and `presence:end` when it finishes.
- On connect, server sends a `presence:snapshot` of all active crew sessions.

## 4. Best practices applied

- **Validation at the edge** (zod) and **authorization on every query** (`owner_id = me` or crew membership).
- **Migrations** versioned in code; DB access isolated in a repository layer.
- **Snapshot pattern** for session history (immutable past).
- **Optimistic UI** for logging sets; server is source of truth.
- **Timer based on timestamps** (`restEndsAt`) not on `setInterval` counts — correct even after the phone sleeps.
- Active workout state persisted server-side → reload-safe.
- Small, vertical, shippable increments (each story is usable end-to-end).
- Automated API tests for every story touching the backend.
- Secrets via env vars (`JWT_SECRET`), `.env.example` committed, `.env` ignored.

## 5. Milestones

| Milestone                    | Outcome                                                                                |
| ---------------------------- | -------------------------------------------------------------------------------------- |
| **M0 – Foundation**          | Monorepo, server, DB, web shell, auth.                                                 |
| **M1 – Solo training (MVP)** | Create routines with days/exercises/weights, run a workout, rest timer, save, history. |
| **M2 – Training together**   | Crews, shared routines, live partner presence (exercise + machine).                    |
| **M3 – Polish**              | PWA install, progress charts, sounds/vibration, deploy.                                |

See [BACKLOG.md](./BACKLOG.md) for the stories.
