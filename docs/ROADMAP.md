# Roadmap — from working prototype to production

## Decisions

| Topic            | Decision                                                                                                                                                             |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Users            | **Invite-only, at most about 10 people**: a crew invite code is needed to sign up                                                                                    |
| Backend          | **Express** stays (Hono considered, not now)                                                                                                                         |
| Hosting          | **Fly.io**: one always-on machine and a 1 GB volume for SQLite. Railway, a GCP VM, Cloud Run with Cloud SQL kept for later                                           |
| Order            | **Design first**, then harden, then deploy                                                                                                                           |
| Design direction | **A · Monochrome editorial**: off-white ground, near-black ink, grey cards, Roboto Slab headings and Inter body, line-art equipment drawings, circle chevron buttons |
| Emojis           | **None anywhere**: UI, notifications, README. Icons are SVG line icons                                                                                               |
| Navigation       | **Home · Routines · Crew · History**; progress charts live inside History                                                                                            |
| Theme            | **Light only** for now (dark variant later, cheap thanks to design tokens)                                                                                           |
| Languages        | **English and Spanish** from the redesign on; follows the phone's language, can be changed in the app                                                                |
| Illustrations    | Prefer a **free, permissively licensed** line-art set; own simple drawings as fallback (see P1.5)                                                                    |

Design reference: Claude Design canvas "Gym Buddy — UI directions", row A (A1 Welcome, A2 Home, A3 Workout, A4 Rest, A5 Crew). Source files in `design/ui-directions/`.

Status legend: ✅ done · ⬜ todo · ❓ needs a decision

---

## Phase 0: Tooling (before touching the UI)

Formatter first, so the redesign diff contains only design changes.

| ID   | Task                                    | Done when                                                                  | Status |
| ---- | --------------------------------------- | -------------------------------------------------------------------------- | ------ |
| P0.1 | Prettier and `.editorconfig`            | `npm run format:check` passes; whole repo formatted in one separate commit | ✅     |
| P0.2 | ESLint (typescript-eslint, react-hooks) | `npm run lint` passes                                                      | ✅     |
| P0.3 | GitHub Actions CI                       | Every push or PR runs typecheck, lint, test and build                      | ✅     |

## Phase 1: Design (direction A)

### 1.1 Finish the design on the canvas (approve before coding)

| ID  | Task                            | Done when                                                                 | Status |
| --- | ------------------------------- | ------------------------------------------------------------------------- | ------ |
| D1  | Navigation structure            | Home · Routines · Crew · History                                          | ✅     |
| D2  | Login and register screens      | Form screens after A1 Welcome                                             | ✅     |
| D3  | Routines list                   | My routines and "Shared with me"                                          | ✅     |
| D4  | Routine editor                  | Days, exercises, targets (sets, reps, kg, rest, machine), share with crew | ✅     |
| D5  | Start workout                   | Pick routine and day; resume an active workout                            | ✅     |
| D6  | Finish summary                  | Duration, volume, sets; finish or discard                                 | ✅     |
| D7  | History list and session detail | Includes edit mode for a past session                                     | ✅     |
| D8  | Progress chart                  | Max weight and volume per exercise, chart in the monochrome style         | ✅     |
| D9  | Crew extras                     | Create or join with code, members, rest-alert toggle                      | ✅     |
| D10 | States                          | Empty, loading, error, offline; train-together banner                     | ✅     |

### 1.2 Implement

| ID    | Task                     | Done when                                                                                                                                                                                                                                                                                        | Status |
| ----- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------ |
| P1.1  | Design tokens            | Colours, type scale, spacing, radius and shadows as CSS variables in `styles.css`                                                                                                                                                                                                                | ✅     |
| P1.2  | Self-hosted fonts        | Roboto Slab and Inter served by the app (fast, works offline in the PWA, no Google request)                                                                                                                                                                                                      | ✅     |
| P1.3  | Icon set                 | One small set of SVG line icons replacing all 37 emoji uses in `web/src` and the push title in `server/src/push.ts`                                                                                                                                                                              | ✅     |
| P1.4  | Base components          | Button (primary, outline, circle), card (light and dark), chip, stepper, list row, bottom nav, rest-timer ring, empty state                                                                                                                                                                      | ✅     |
| P1.5  | Line-art illustrations   | Search free sets (MIT, ISC, CC0 or similar; licence checked and recorded in `docs/CREDITS.md`) for equipment drawings (rack, bench, machine, dumbbell, cable); own simple drawings for anything missing                                                                                          | ✅     |
| P1.5b | Translations (EN and ES) | All UI text in `web/src/i18n/en.ts` and `es.ts` (small own helper, no library); language from phone, switch in profile, saved per user; dates and numbers via `Intl`; server error messages and the push notification translated; a key missing in one language fails the TypeScript check in CI | ✅     |
| P1.6  | Restyle screens          | Login, Workout (start, active, rest, finish), Routines, Routine editor, Crew, History, History detail, Progress                                                                                                                                                                                  | ✅     |
| P1.7  | App identity             | App icon, manifest colours and splash screen in direction A; README title without emoji                                                                                                                                                                                                          | ✅     |
| P1.8  | Quality check            | Contrast AA, tap targets 44 px or more, iPhone and Android screenshots, existing tests pass                                                                                                                                                                                                      | ⬜     |

## Phase 1b: Routines from real use

Rule: a field gets its own place only if the app does something with it; everything else goes in notes (RIR, per side, week rules).

| ID  | Task                   | Done when                                                                                                               | Status |
| --- | ---------------------- | ----------------------------------------------------------------------------------------------------------------------- | ------ |
| R1  | Rep ranges and seconds | Target is a range (5-7); a set counts reps or seconds (plank); weight 0 shows as no weight; seconds add no volume       | ✅     |
| R2  | Supersets              | "Superset with next" in the editor; the server goes straight to the next exercise and rests only after each round       | ✅     |
| R3  | Import from text       | Pasted routine read by Claude into the editor, unsaved; same checks as a manual save; text not stored; 10 imports a day | ✅     |
| R3b | Try import for real    | Run with `ANTHROPIC_API_KEY` on the real Spanish routine; fix the prompt if anything comes out wrong                    | ⬜     |
| R4  | "Go up in weight" hint | When every set of an exercise reached the top of its range last time, the workout suggests the next weight step         | ⬜     |

## Phase 2: Pre-deploy hardening

| ID  | Task              | Done when                                                                                                                                                                       | Status |
| --- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| H1  | Lock down CORS    | API and Socket.IO accept only the app's origin in production (today `*`)                                                                                                        | ⬜     |
| H2  | Security headers  | `helmet` with a CSP that still allows the service worker, push and self-hosted fonts                                                                                            | ⬜     |
| H3  | Rate limiting     | Login and register return 429 after too many attempts; real client IP behind Fly's proxy                                                                                        | ⬜     |
| H4  | Password rules    | Minimum length on server and web                                                                                                                                                | ⬜     |
| H5  | Token lifetime    | 30-day JWT reviewed; logout clears it                                                                                                                                           | ⬜     |
| H6  | Graceful shutdown | SIGTERM closes HTTP, sockets and SQLite cleanly                                                                                                                                 | ⬜     |
| H7  | Backups           | Fly volume snapshots, plus Litestream to object storage                                                                                                                         | ⬜     |
| H8  | Restore drill     | A backup restored into a fresh volume works                                                                                                                                     | ⬜     |
| H9  | Sign-up policy    | Invite-only: sign-up needs a crew invite code (first account excepted); invite links prefill it; `SIGNUP_CODE` for people who train alone (no crew); `SIGNUP=open` turns it off | ✅     |
| H10 | Delete my account | User can delete their account and data                                                                                                                                          | ⬜     |
| H11 | Privacy page      | What we store, why, how to delete                                                                                                                                               | ⬜     |
| H12 | Smoke test        | One end-to-end browser test: register, start workout, log set, rest, finish                                                                                                     | ⬜     |

## Phase 3: Deploy to Fly

| ID  | Task                 | Done when                                                                        | Status |
| --- | -------------------- | -------------------------------------------------------------------------------- | ------ |
| F1  | Fly account and CLI  | **You**: create account (card needed), `fly auth login`                          | ⬜     |
| F2  | Region and size      | `scl` confirmed (else `gru`); 256 MB or 512 MB after measuring                   | ⬜     |
| F3  | App, volume, secrets | Unique app name; `gym_buddy_data` volume; `JWT_SECRET` and VAPID keys            | ⬜     |
| F4  | First deploy         | `/api/health` OK; full flow tested on 2 phones (HTTPS, install, push, live crew) | ⬜     |
| F5  | Auto-deploy          | GitHub Action deploys `main` after CI passes                                     | ⬜     |
| F6  | Monitoring           | Sentry (free) and an uptime check on `/api/health`                               | ⬜     |
| F7  | Domain (optional)    | Custom domain via `fly certs add`                                                | ❓     |

## Later

- **Login upgrade**: Google sign-in, email and password reset (Resend free tier); Sign in with Apple with the native app
- **Features from real use**: drop sets, S3.10 live-status privacy toggle
- **Native apps**: Capacitor (iOS and Android), native push, store listings
- **Dark variant of direction A**, if wanted for the gym floor
- **Exercise library** (see below)

---

## Later, optional: Exercise library (how-to, muscles, images, video)

Optional feature: the app works fully without it. Exercises stay free-text unless the user picks one from the library.

Goal: when adding an exercise to a routine, pick it from a library. On the workout screen, "How to" shows steps, muscles and pictures.

| ID  | Task                                                              | Done when                                                                                                                                                                                                                                                                    | Status |
| --- | ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| X1  | Import Free Exercise DB (yuhonas, Unlicense, about 876 exercises) | A script downloads `exercises.json` and stores it in our SQLite DB; re-runnable                                                                                                                                                                                              | ⬜     |
| X2  | Host images ourselves                                             | The 2 photos per exercise copied to our storage (not hot-linked from GitHub); lazy-loaded                                                                                                                                                                                    | ⬜     |
| X3  | Link routine exercises to the library                             | Optional `library_id` on exercises; autocomplete when typing a name; free-text still allowed (machines like "Leg press #2" stay ours)                                                                                                                                        | ⬜     |
| X4  | "How to" sheet                                                    | Steps, primary and secondary muscles, equipment, start and end photo, in direction A style                                                                                                                                                                                   | ⬜     |
| X5  | Content corrections                                               | Small override layer for outdated tips on big lifts (squat, deadlift, bench)                                                                                                                                                                                                 | ⬜     |
| X6  | Spanish exercise text                                             | The app is EN and ES, so how-to text needs Spanish: wger or RepDB (check licences and attribution), or our own translation of the most used ~100 exercises. Videos need no translation, so English-only MuscleWiki ($10 plan) is enough if Spanish text comes from elsewhere | ⬜     |
| X7  | Video with **MuscleWiki** (preferred, to try)                     | Try it first in their free Playground. If it convinces, use the Testing plan ($10/month, 1,000 calls) behind our server with caching, only if their terms allow it. Video plays on demand from the "How to" sheet                                                            | ⬜     |
| X8  | Muscle map (optional)                                             | Body outline that highlights the worked muscles: line art, fits direction A                                                                                                                                                                                                  | ⬜     |

MuscleWiki API facts (from api.musclewiki.com, 2026-12; re-check before paying):

- Free key: 500 calls a month, **Playground only**. Direct calls from our app need **Testing, $10/month** (1,000 calls).
- Non-English content needs **Growth, $39.99/month**. All paid plans include commercial use.
- Read the terms before building: caching, storing video URLs, attribution.
- About 1,900 exercises and more than 7,700 videos.

Notes: the Free Exercise DB dataset is English only, and its photos are real photos. To fit the monochrome style, show them in grayscale inside rounded cards. None of these sources have been tested from this project yet, so verify the URLs and licences when we start.

---

## Open questions

1. **Domain**: use the free `*.fly.dev` address first, or buy a domain?
2. **Import model**: keep Claude Opus 5.5 for imports, or a cheaper model once tried on real routines?

## Running costs (estimates, verify before paying)

| Item                                                                   | Cost                                                             |
| ---------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Fly machine, shared-cpu-1x, 256–512 MB                                 | about $2.20–3.70 / month                                         |
| Fly volume, 1 GB                                                       | about $0.15 / month                                              |
| Backup storage (Litestream)                                            | free to a few cents / month                                      |
| Domain (optional)                                                      | about $10–20 / year                                              |
| Sentry, uptime monitor, GitHub Actions (public repo), Resend free tier | $0                                                               |
| **Web total**                                                          | **about $3–5 / month**                                           |
| Native apps later                                                      | + $99 / year Apple, + $25 once Google                            |
| Import from text (optional, Claude API)                                | rough estimate a few cents per import; at most 10 per user a day |
| MuscleWiki videos (optional)                                           | + $10 / month (English); + $39.99 / month for other languages    |
