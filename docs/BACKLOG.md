# Backlog — incremental stories

Status legend: ✅ done · 🚧 in progress · ⬜ todo

## M0 — Foundation

| ID   | Story                                             | Acceptance criteria                                                        | Status |
| ---- | ------------------------------------------------- | -------------------------------------------------------------------------- | ------ |
| S0.1 | As a dev I can run the whole app with one command | `npm install && npm run dev` starts API (:4000) and web (:5173) with proxy | ✅     |
| S0.2 | DB schema + migrations                            | Tables from PLAN §3 created on boot; versioned migrations                  | ✅     |
| S0.3 | As a user I can register / log in                 | Username+password, bcrypt, JWT; session persists on reload; logout         | ✅     |
| S0.4 | App shell & navigation                            | Mobile-first layout, bottom nav: Workout · Routines · Crew · History       | ✅     |

## M1 — Solo training (MVP)

| ID   | Story                                               | Acceptance criteria                                                              | Status |
| ---- | --------------------------------------------------- | -------------------------------------------------------------------------------- | ------ |
| S1.1 | As a user I can create a routine with several days  | Name, description; add/rename/reorder/delete days                                | ✅     |
| S1.2 | As a user I can add exercises to a day with targets | Name, machine/station, sets, reps, weight (kg), rest (s), notes; reorder/delete  | ✅     |
| S1.3 | As a user I can start a workout from a routine day  | Snapshot of exercises created; only one active session per user                  | ✅     |
| S1.4 | As a user I log each set                            | Reps & weight prefilled from target/last set, editable; "✓ Done set"             | ✅     |
| S1.5 | Rest timer after each set                           | Countdown starts automatically; +15s / skip; vibrates at 0; actual rest saved    | ✅     |
| S1.6 | Workout survives reloads                            | Active session restored from server; timer from timestamps                       | ✅     |
| S1.7 | Finish / discard workout                            | Finish saves duration & summary; discard deletes                                 | ✅     |
| S1.8 | History list & session detail                       | Date, routine/day, duration, volume; detail shows every set (reps, weight, rest) | ✅     |
| S1.9 | Prefill from last time                              | When starting, weights default to what you lifted last time for that exercise    | ✅     |

## M2 — Training together

| ID   | Story                                                | Acceptance criteria                                                                                                       | Status |
| ---- | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ------ |
| S2.1 | As a user I can create a crew and get an invite code | 6-char code, copy/share button                                                                                            | ✅     |
| S2.2 | As a user I can join a crew with a code / leave it   | Member list visible                                                                                                       | ✅     |
| S2.3 | Share a routine with my crew                         | Toggle on routine; crew members see it under "Shared with me"                                                             | ✅     |
| S2.4 | Use or copy a shared routine                         | Start a workout from it, or copy into my routines to edit                                                                 | ✅     |
| S2.5 | Live presence of partners                            | Crew screen shows who is training: routine, day, **exercise + machine**, set x/y, resting countdown; updates in real time | ✅     |
| S2.6 | "Partners now" banner on the workout screen          | While training, see compact partner status                                                                                | ✅     |

## M3 — Polish

| ID    | Story                                                  | Acceptance criteria                                                                                                              | Status                                                 |
| ----- | ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| S3.1  | Exercise progress chart                                | Max weight / volume over time per exercise                                                                                       | ✅                                                     |
| S3.2  | PWA (installable, offline shell)                       | Manifest + service worker; add to home screen                                                                                    | ✅                                                     |
| S3.3  | Sound + notification when rest ends (screen locked)    | Server-scheduled Web Push; iPhone needs the app added to Home Screen                                                             | ✅                                                     |
| S3.4  | Edit a finished session                                | Fix wrong reps/weights in history                                                                                                | ✅                                                     |
| S3.5  | Deploy                                                 | Dockerfile + deploy to Fly.io/Render with persistent volume                                                                      | ✅ (config ready; first deploy needs your Fly account) |
| S3.6  | Workout with a partner on the same routine             | "Train together" on a partner card starts their workout for you (your own weights); both see "with …" and who is on each machine | ✅                                                     |
| S3.7  | Supersets / drop sets                                  | Group exercises; mark set type                                                                                                   | ⬜                                                     |
| S3.8  | Server-time sync for timers                            | Compensate phone clock skew using server `Date` header                                                                           | ✅                                                     |
| S3.9  | Sync my own active workout across my devices           | Workout screen refreshes on `presence` for my own user                                                                           | ✅                                                     |
| S3.10 | Choose which crew-mates see me / "hide my live status" | Privacy toggle                                                                                                                   | ⬜                                                     |
