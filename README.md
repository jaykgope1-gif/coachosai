# CoachOS AI (Beta)

An MVP for online and in-person fitness coaches: one place for programs, check-ins and client
progress, with AI doing the first draft of the boring parts.

## The five screens

| Screen | Path | What it does |
| --- | --- | --- |
| Login / Sign up | `/login` | Email + password, plus a one-click demo account. |
| Dashboard | `/dashboard` | Roster with On track / Needs attention / At risk status and an at-risk alert panel. |
| Client profile | `/clients/:id` | Goals, progress chart, workout history, check-in history, coach notes. |
| AI Program Builder | `/program-builder` | Pick a client, press Generate, edit every exercise/set/rep, save or assign. |
| Check-ins | `/check-ins` | AI-summarised inbox with flags, plus a shareable client check-in form at `/check-in/:token`. |

## What is real and what is sample

Real: accounts and sessions, the database, program generation, check-in summarisation and
re-generation, the flagging logic, saving and assigning programs, coach notes, and submissions
from the public check-in form.

Sample: the nine clients and their histories are seeded example data, labelled **Sample data**
in the app. Their check-in summaries were produced once by the live AI model and stored, so the
inbox is populated before the first real submission. No testimonials, user counts or results are
invented anywhere.

## Running it

```sh
pnpm install
pnpm db:push     # generate + apply migrations
pnpm dev         # http://localhost:3000
```

`pnpm check` typechecks and `pnpm build` produces the production bundle (Express serves
`dist/public` in production).

## Demo helpers

- `node scripts/reset-demo-data.cjs` — wipes the demo roster so the next demo sign-in re-seeds
  the sample data from scratch (useful before showing the app to a tester).
- `pnpm tsx scripts/generate-sample-summaries.ts` — regenerates the stored sample check-in
  summaries with the live model. Requires the project environment.

## Model configuration

AI calls go to Google's Gemini API (`server/ai.ts`), authenticated with `GEMINI_API_KEY` from
`.env`. The model defaults to `gemini-3-flash-preview` and can be overridden with the
`COACHOS_MODEL` environment variable.
Every call sets an explicit output-token ceiling, because the platform default truncates a
multi-day program mid-JSON.


## Beta hardening

- AI generation is capped at 12 program drafts per coach/IP/day; check-in summarisation/regeneration is capped at 40 per coach/IP/day. Demo entry, login attempts, public form reads and public submissions have separate IP/token limits.
- Sign-up requires a valid, active, single-use beta invite row. The public demo button and automatic sample-roster seeding are disabled; retained demo rows are marked non-public and preserved for recovery.
- Set a protected random `APP_SESSION_SECRET` of at least 64 characters in Production before publishing. The platform JWT secret is not used by CoachOS AI's self-managed cookie sessions; there is no application fallback secret.
- The public check-in form has input caps, consent text and a honeypot. Client free text is delimited as untrusted data before it reaches the model, and summaries are schema-validated before storage.
- Assigning a program creates a read-only `/program/:token` link with copy and print actions. Coaches can revoke/rotate client-facing links. The founder-only `/admin/invites` and `/admin/feedback` pages manage beta access and collect tester feedback.

The limiter is intentionally in-memory for this single-container beta. A multi-instance launch should move it to a shared store. The current model route does not expose pricing metadata in this environment; the hard caps bound worst-case volume to 1,560 AI calls per coach per 30 days across program + summary endpoints, but a dollar estimate requires the selected provider's current pricing.
