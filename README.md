# CoachOS AI (Beta)

An MVP for online and in-person fitness coaches: one place for programs, check-ins and client
progress, with AI doing the first draft of the boring parts. Every AI output is a draft for the
coach to review.

## Screens

| Screen | Path | What it does |
| --- | --- | --- |
| Landing page | `/` | The public front door (the Instagram link): what CoachOS does, and "Request beta access" (name, email, optional WhatsApp, kind of coaching, number of clients, consent). Logged-in coaches go straight to their dashboard. |
| Login / Sign up | `/login` | Email + password; sign-up needs a single-use beta invite. An invite link (`/login?invite=CODE`) opens Sign up with the code filled in. |
| Dashboard | `/dashboard` | "Needs attention today" (unread flagged check-ins; early signs a client may drop off, with "Send a nudge"), then "This week's check-ins" (a reminder round: who hasn't checked in since Monday, each with a ready WhatsApp reminder), then "Your week with CoachOS" (last 7 days: check-ins handled, problems spotted early, programs built, active clients, estimated time saved), then the roster with On track / Needs attention / At risk. |
| Pricing survey | dashboard card | 14 days after joining, coaches (not the founder) are asked once: how disappointed without CoachOS, would they pay R299 a month, what would make it a yes. Answers go to Admin → Beta activity and Feedback. |
| Client profile | `/clients/:id` | Goals, progress chart, training logs, check-ins, notes, photos, delete client. Right after Add client: "Send their welcome" (one WhatsApp message with both private links). |
| AI Program Builder | `/program-builder` | AI draft of a weekly program for the coach to edit, save or assign. |
| Check-ins | `/check-ins` | AI-summarised inbox with flags; summaries can be retried; "Suggest a reply" drafts a WhatsApp reply (friendly, direct or short) to copy or open in WhatsApp (straight into the client's chat when their optional WhatsApp number is saved). |
| Account settings | `/account` | Change password, log out of all devices, delete account. |
| Client pages (no login) | `/check-in/:token`, `/log/:token` | Weekly check-in form; training log (+ photos when enabled). |
| Admin (founder) | `/admin/activity`, `/admin/log`, `/admin/requests`, `/admin/invites`, `/admin/coaches`, `/admin/ai-usage`, `/admin/feedback` | Beta activity (each coach Active / Slowing down / Not started, this week's numbers, pricing-survey answers), activity log (logins, failed logins, important changes and founder actions with address and device type, kept 90 days), access requests from the landing page ("Create invite", then send it on WhatsApp or email with one tap), invites, coach accounts (client counts, password resets, delete a test account by typing its email), AI usage, tester feedback. |
| Terms / Privacy / Support | `/terms`, `/privacy`, `/support` | Draft wording for professional review. |

## Running it locally

Needs Node.js (LTS), pnpm 10 and a MySQL-compatible database (MySQL 8 or MariaDB).

```sh
pnpm install
pnpm db:migrate   # apply the database migrations in drizzle/
pnpm dev          # http://localhost:3000
```

`pnpm check` typechecks, `pnpm test` runs the tests, `pnpm build` produces the production bundle
and `pnpm start` runs it (Express serves `dist/public`).

`pnpm test:db` runs the data-isolation tests against a real database: `TEST_DATABASE_URL`, or your
`DATABASE_URL` with `_test` added to the database name (create it first, e.g.
`CREATE DATABASE coachos_test`). It refuses any database whose name doesn't end in `_test`, applies
the migrations, and removes everything it adds. Run it before every deploy.

**Hosting:** see [DEPLOY.md](DEPLOY.md) (hosting choice, production settings, backups and a
test restore) and [FIRST_RUN_CHECKLIST.md](FIRST_RUN_CHECKLIST.md). The Docker image applies
migrations on start (`node scripts/migrate.mjs`, also `pnpm db:migrate:prod`), and the admin
helpers are bundled as `node dist/scripts/manage-beta-invites.js` and `node dist/scripts/set-admin.js`.

## Environment variables

Put these in `.env` locally (never commit it) or in your host's settings in production.

### Required

| Name | What it's for |
| --- | --- |
| `DATABASE_URL` | MySQL connection, e.g. `mysql://user:password@host:3306/coachos`. |
| `APP_SESSION_SECRET` | Signs login sessions. At least 64 random characters; the app refuses to start without it. Changing it logs everyone out. |

### Needed for AI features

| Name | What it's for |
| --- | --- |
| `GEMINI_API_KEY` | Google Gemini API key (from aistudio.google.com). Without it the app runs, but program drafts and check-in summaries are off (check-ins are still saved as "summary pending"). |
| `COACHOS_MODEL` | Optional. Gemini model name; default `gemini-3-flash-preview`. |
| `AI_PRICE_INPUT_PER_MILLION`, `AI_PRICE_OUTPUT_PER_MILLION` | Optional. US$ per million tokens used for the cost estimate on Admin → AI usage (defaults 0.50 and 3.00). |
| `AI_DAILY_CALL_LIMIT` | Optional. Most model calls per day across all coaches, retries included (default 600). When reached, AI pauses until midnight; check-ins are still saved. |
| `COACHOS_LOCKDOWN` | Kill switch, leave empty normally. `signups` refuses sign-up, "Request beta access" and the demo; `all` pauses everything except logging in and the founder's admin pages. Remove it to switch back on. |
| `ALERT_WEBHOOK_URL` | Optional. A Slack or Discord "incoming webhook" address. Posts a short note (never client details, emails or request contents) for: unexpected errors and a failing database health check (at most one per kind every 15 minutes); new beta requests; an account locked by wrong passwords; spikes: 30 failed logins in 15 minutes, 10 sign-ups or 15 beta requests in an hour, an address blocked for guessing client links, 20 server errors in 10 minutes; AI usage passing 50% and 80% of the daily ceiling, and reaching it. |

### Optional

| Name | What it's for |
| --- | --- |
| `DATABASE_CA_CERT` | CA certificate (PEM) of a managed database. When set, the connection uses verified TLS with it (needed on DigitalOcean). Leave empty locally. |
| `PORT` | Port to listen on (default 3000). |
| `NODE_ENV` | `production` when hosted (set by `pnpm start` and the Dockerfile). |
| `TRUST_PROXY` | Number of proxies in front of the app (usually `1` on a hosting platform). Leave empty locally. Never `true`. |
| `PHOTOS_ENABLED` | `true` to allow progress-photo uploads. Keep `false` until privacy, terms, deletion and backups are ready. |
| `PHOTO_STORAGE` | `local` (development folder) or `s3` (required in production if photos are on). |
| `PHOTO_LOCAL_DIR` | Folder for `PHOTO_STORAGE=local` (default `./.local-photo-storage`). |
| `S3_ENDPOINT`, `S3_BUCKET`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | Private bucket for photos when `PHOTO_STORAGE=s3` (Cloudflare R2, Backblaze B2 or AWS S3). |
| `COACHOS_DEMO_ENABLED`, `COACHOS_DEMO_PASSWORD` | Old demo account recovery; leave off. |

Nothing from the Manus platform is needed.

## Admin helpers

- `pnpm beta:invites create --label "Coach name"` — make a single-use invite (also in Admin → Beta invites).
- `pnpm admin:set --email you@example.com` — make an account the (single) admin.
- `node scripts/reset-demo-data.cjs` — wipe the old demo roster.

## AI, privacy and cost

AI calls go to Google Gemini (`server/ai.ts`) with an explicit output-token ceiling. Only client
initials (never names or emails), goals, training details, injury notes, coach instructions and
check-in answers are sent; photos and training logs never are. Suggested replies and nudges send no name,
initials or WhatsApp number at all: the model writes `{{first_name}}` and the server fills in the client's first name. Every request is counted per day in
Admin → AI usage.

## Beta hardening

- AI allowances are kept in the database, so restarts and new IP addresses don't reset them:
  12 program drafts and 60 check-in requests (summaries and suggested replies) per coach per day (a client's check-in counts towards their
  coach; over the limit it is saved as "summary pending"), plus a ceiling on model calls per day
  for everyone (`AI_DAILY_CALL_LIMIT`, default 600). Set a spend cap at Google as well.
- In-memory limits for logins, sign-ups, beta access requests (5 per address per hour, plus a hidden field that quietly drops bots), feedback, public forms (check-ins: 5 per link per hour from
  any address), program pages, training logs, photo uploads, and AI bursts (30 per coach per 10
  minutes, on top of the daily allowance). Client IPs come from `X-Forwarded-For` only through `TRUST_PROXY`.
- Link guessing and floods: after 30 wrong client or program links in an hour, an address can't look up
  any link; one request may bundle at most 10 calls; the rate limiter keeps at most 20,000 entries per
  kind, so a flood can't fill the server's memory.
- Times are stored and read in UTC; `TZ` only decides what "today" is.
- Public program links show the program, the client's first name and goal, and the coach's name —
  never coach notes.
- Sign-up requires a valid, single-use invite; signing up with an existing email doesn't use it.
- Sessions last 7 days. "Log out" ends that session on the server; password change, founder reset
  and "Log out of all devices" end every session. Logins are limited per IP (10 per 15 minutes)
  and per account (20 wrong passwords an hour). A locked account still opens on devices the coach has
  logged in from before (a signed "known device" cookie), so a stranger's guesses can't lock them out.
- Public check-ins are saved and answered at once; the AI summary is written in the background, so
  an AI outage never loses answers or keeps the client waiting. Identical answers sent again within
  30 minutes are ignored. The client's form keeps unsent answers on their phone.
- Check-ins are flagged by fixed rules (pain reported, energy or sleep 2/5 or lower, under 70% of
  planned sessions) as well as by the AI; the rules can raise a flag the AI didn't, never lower one.
- If the database is unreachable, coaches see "can't connect, still logged in" rather than the login page.
- Unexpected errors are logged on the server (and alerted via `ALERT_WEBHOOK_URL` if set) and shown
  to users as a next step; input mistakes get a plain-English message.
- The rate limiter is in memory for this single-container beta; a multi-instance launch should
  move it to a shared store.
