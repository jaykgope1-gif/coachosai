# CoachOS AI (Beta) — MVP Implementation Plan

## Goal

A working, clickable, mobile-responsive MVP for online and in-person fitness coaches that proves
the core value (time saved writing programs and reading check-ins) in under two minutes. Exactly
five screens. Nothing outside them.

## Tech stack

| Layer | Choice |
| --- | --- |
| Frontend | React 19 + TypeScript + Tailwind CSS v4, `wouter` routing, `recharts` for the progress chart |
| Backend | Express + tRPC (the managed `web-db-user` starter) |
| Database | Manus-managed MySQL via Drizzle ORM (starter default; the user's "lightweight backend/database such as Supabase" slot) |
| AI | Manus platform LLM (`MANUS_API_URL` + `MANUS_API_KEY`), OpenAI-compatible `/v1/chat/completions`, JSON-schema structured output. No separate provider key. |
| Hosting | Manus container publication (Express + built static assets) |

## Data model (Drizzle, MySQL)

| Table | Columns | Purpose |
| --- | --- | --- |
| `coaches` | `id`, `email` (unique), `name`, `passwordHash`, `createdAt`, `lastSignedIn` | Login / sign up. Replaces the starter's Manus-OAuth `users` table, because the brief explicitly asks for email + password. |
| `clients` | `id`, `coachId` (FK), `name`, `email`, `goal`, `experienceLevel`, `daysPerWeek`, `equipment`, `injuriesNotes`, `focusLift`, `startWeightKg`, `currentWeightKg`, `weeklyTarget`, `sessionsPlanned`, `sessionsCompleted`, `lastCheckInAt`, `checkInToken` (unique), `createdAt` | One row per example client. Status is derived, not stored. |
| `checkIns` | `id`, `clientId` (FK), `submittedAt`, `answers` (JSON), `summary` (text), `flag` (`ok`/`attention`), `source` (`sample`/`form`), `readAt` | Inbox entries + the client-facing form submissions. |
| `programs` | `id`, `clientId` (FK), `title`, `summary`, `coachNotes`, `days` (JSON), `status` (`draft`/`assigned`), `createdAt`, `updatedAt` | AI-generated weekly drafts, saved/assigned after editing. |
| `coachNotes` | `id`, `clientId` (FK, unique), `body`, `updatedAt` | The coach notes box on the Client Profile. |
| `workoutSessions` | `id`, `clientId` (FK), `performedAt`, `name`, `focus`, `volumeKg`, `status` (`completed`/`missed`) | Workout history + adherence. |

### Client status derivation (drives the dashboard)

- **At risk** — no check-in for 10+ days (gone quiet), or the newest check-in is flagged for
  attention and is 7+ days old.
- **Needs attention** — no check-in for 5+ days, a flagged check-in, or adherence below 70%.
- **On track** — everything else.

Status is computed server-side from `checkIns` + `workoutSessions` so the dashboard is a real
signal, not a stored label.

## Screens and routes

| Route | Screen |
| --- | --- |
| `/login` | Login / Sign up (email + password). One-click "Open the demo account" for showing beta testers. |
| `/dashboard` | Client roster with status pills + "At-risk clients" alert panel (gone quiet / missed check-ins / flagged). |
| `/clients/:id` | Client Profile: goals, progress chart (weight or key lift), workout history, weekly check-in history, coach notes box. |
| `/program-builder` and `/program-builder/:clientId` | AI Program Builder: 5 inputs → Generate → fully editable draft → Save & assign. |
| `/check-ins` | Inbox of check-ins with AI summaries + attention flags, plus the shareable client form link. |
| `/check-in/:token` | Public client-facing form, 5 short questions, no login. |
| `/` | Redirects to `/dashboard` when authenticated, `/login` otherwise. |

Route manifest is served at `client/public/manus-routes.json`.

## Server modules

- `server/_core/auth.ts` — password hashing (scrypt, Node crypto), session token mint/verify
  (HMAC-SHA256 signed cookie), `coachos_session` cookie, `authenticateRequest`.
- `server/_core/context.ts` — resolves the coach from the session cookie instead of Manus OAuth.
- `server/db.ts` — coach lookups, client/check-in/program/notes queries, status derivation.
- `server/sampleData.ts` — the 9 example clients with history, progress series and check-ins.
- `server/seed.ts` — idempotent seeding of the demo coach and of a fresh coach's own copy of the
  sample roster, so each beta tester's edits stay private.
- `server/ai.ts` — platform LLM calls: `generateProgram()` (JSON schema) and `summarizeCheckIn()`
  (JSON schema: 2–3 line summary + attention flag), with parse/retry/fallback handling.
- `server/routers.ts` — `auth`, `clients`, `programs`, `checkIns`, `ai`, `checkinForm` routers.

The starter's Manus OAuth routes (`server/_core/oauth.ts`, `sdk.ts`) are removed from the request
path along with `startLogin`.

## Design

**Design Movement** — "Precision Coach": modern performance-SaaS, closer to a good training log
app (Whoop/Linear energy) than a health-startup gradient fest. Dark, calm, instrument-panel.

**Core Principles**
1. Signal first — status, flags and numbers are the loudest thing on every screen; chrome is quiet.
2. One obvious next action per screen, always in the same place.
3. Dense where coaches need data, generous everywhere else — no filler panels.
4. Everything editable in place: the coach, never the machine, has the last word.

**Color Philosophy** — `#0B1020` deep navy is the "quiet room" the app lives in: low glare for a
coach checking in at 6am or 10pm, and it makes data glow. White text carries the facts.
Electric lime `#C6FF3D` is reserved strictly for *action and liveness* — primary buttons, the
live/assigned state, the progress line — so it reads as energy, never as decoration.
Soft grey `#A0A7B8` carries secondary labels and metadata, keeping hierarchy legible without
extra borders. Risk status uses amber and coral so the lime stays meaningful.

**Layout Paradigm** — A persistent left rail on laptop (brand, three destinations, coach identity)
that collapses to a bottom tab bar on phone; content sits in a single wide column of stacked,
loosely spaced cards rather than a dense grid. The dashboard opens with a slim at-risk banner
strip above the roster, so the most urgent information is never below the fold.

**Signature Elements**
1. The lime "pulse line" — a thin lime progress rule under section titles and along the chart,
   the visual signature of the brand.
2. Status pills with a filled dot and a tinted, low-opacity background.
3. Rounded 16px cards with a 1px hairline border and no drop shadows.

**Interaction Philosophy** — Fewest clicks: choosing a client is one click from the dashboard,
the builder is pre-filled from that client, and "Generate" is the only decision before editing.
Every destructive or generative action is reversible or explicit; nothing silently overwrites.

**Animation** — 150–250ms ease-out only. Cards fade-and-lift 4px on mount, staggered by index.
The generate button shows an inline skeleton shimmer while the model streams back. Status pills
never bounce. `prefers-reduced-motion` disables the lift and the shimmer.

**Typography System** — Inter (400/500/600/700), loaded from Google Fonts with a system-sans
fallback. Headings 600 with tight tracking; numbers and metric values use tabular figures so
columns of data line up. Body 15px/1.6. Labels are 11–12px uppercase with 0.08em tracking.

**Brand Essence** — The one place a fitness coach runs programs and check-ins, so nobody silently
quits. *Confident, unfussy, fast.*

**Brand Voice** — Direct and human, like a good coach. No hype, no fake numbers.
Example lines: "Nine clients. Two need you today." / "AI drafts. You decide."

**Wordmark & Logo** — A lime "pulse" glyph: a rounded square with a heartbeat line cutting
through it, drawn as inline SVG next to the "CoachOS" wordmark set in Inter 600 with a lighter
"AI" and a small "(Beta)" chip.

**Signature Brand Color** — Electric lime `#C6FF3D`.

## Project structure

```
client/src/
  App.tsx                 routes + AppShell + auth gate
  components/AppShell.tsx  rail / bottom nav, header, brand mark
  components/ui/*          starter primitives (kept)
  components/coach/*       StatusPill, MetricCard, SampleDataBadge, ProgressChart, EmptyState
  pages/Login.tsx  Dashboard.tsx  ClientProfile.tsx  ProgramBuilder.tsx  CheckIns.tsx  ClientCheckIn.tsx
  lib/trpc.ts, lib/format.ts
client/public/manus-routes.json
server/_core/  index.ts, context.ts, auth.ts, llm.ts (platform client), trpc.ts, cookies.ts
server/routers.ts, server/db.ts, server/ai.ts, server/sampleData.ts, server/seed.ts
drizzle/schema.ts, drizzle/0001_*.sql
```

## What is real vs. sample

- **Real**: email/password accounts, session handling, every write (notes, program drafts,
  assignments, check-in statuses), status derivation, and both AI calls (program generation and
  check-in summaries) against the live platform model.
- **Sample**: the nine example clients, their history, progress series and the check-ins already
  in the inbox. All clearly labelled "Sample data" in the UI. No testimonials, user counts or
  client results are fabricated anywhere.

## Constraints carried from the brief

- No payments, billing, nutrition, messaging, native apps, video, integrations, admin, teams, or
  settings pages.
- No dead buttons, no placeholder text.


## Hardening revision — 2026-10-06

### Audit findings

- Cookie security was already correct for embedded HTTPS Preview (`httpOnly`, `Secure`, `SameSite=None`). Password verification already used `scrypt` plus `timingSafeEqual`, and roster queries were coach-scoped.
- Critical gaps were unlimited AI/public calls, open sign-up, a development fallback session secret, no login throttling, un-delimited client text in the summary prompt, and no real-client or assigned-program handoff.
- The platform secret input card was offered for `APP_SESSION_SECRET` but cancelled by the user. The server therefore intentionally fails closed without a 32+ character `APP_SESSION_SECRET`, `MANUS_JWT_SECRET`, or `JWT_SECRET`; preview validation uses an ephemeral local-only secret. Production publication remains blocked until a protected secret is configured.

### Implementation decisions

- P0 uses a small in-memory limiter keyed by IP plus coach/token identity. Limits are explicit in `server/limits.ts`: program generation 12/day, summaries 40/day, demo entry 20/day/IP, public form reads 60/hour/token+IP, public submissions 5/hour/token+IP, login attempts 10/15 minutes/IP. This is deliberately suitable for one container, not a multi-instance deployment.
- Sign-up requires `COACHOS_INVITE_CODE`; the one-click demo remains available but is capped. Check-in submissions cap text at 500 characters, require literal consent, include a blank honeypot field, and render stored summaries as text.
- P1 adds coach-scoped create/update/reset mutations, sample ownership, an assigned program `shareToken`, `/program/:token`, copy-link and print actions. Sample dates were already relative (`daysAgo`) and remain relative.
- P2 removes unused starter dependencies/files, adds focused tests, and keeps AI model selection behind `COACHOS_MODEL` and `server/ai.ts`.

### Current project structure additions

```
server/limits.ts                 in-memory abuse/cost limits
server/hardening.test.ts         auth/status/rate-limit/AI validation tests
client/src/pages/ProgramShare.tsx public read-only assigned program
scripts/reset-demo-data.cjs      clean demo reset helper
```
