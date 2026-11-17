# CoachOS AI (Beta)

For fitness coaches (coaches only, not solo trainees). The promise: **every Monday, CoachOS tells
you which clients need you this week, why, and what to do — in 5 minutes.** Programs, check-ins and
client progress live in one place, with AI doing the first draft of the boring parts. Every AI
output is a draft for the coach to review.

## Screens

| Screen | Path | What it does |
| --- | --- | --- |
| Home | `/` | Logged-out visitors: landing page (headline, three benefits, a picture of This week with fictional sample clients, "Join the beta" email sign-up, Log in). Logged-in coaches go to This week. |
| Login / Sign up | `/login` | Email + password; sign-up needs a single-use beta invite. "Forgot password?" appears when reset emails are set up. |
| Forgot / reset password | `/forgot-password`, `/reset-password/:token` | Emailed link (Resend), single use, 30 minutes; same answer whether or not the email has an account. |
| This week (home) | `/this-week` | Who needs you this week, ranked, with the evidence for each reason, a suggested next step and a copyable message. Mark Done / Next week / Not needed (with a note); a new check-in reopens a handled client. |
| Clients | `/dashboard` | "Needs you this week" count (links to This week), then every client with search and sorting (status, name, last check-in, adherence). Each status shows its reason in words, from the same rules as This week. CSV import (template, preview with errors), "Export all data", first-steps checklist. |
| Client profile | `/clients/:id` | Tabs: **Overview** (status and every reason, program vs logged, latest check-in, your weekly actions, goals, client links) · **Training** (program, progress chart, sessions, weigh-ins, lifts, photos) · **Check-ins** · **Notes** (and delete client). Includes goals, progress chart, program vs logged (last week and this week, day by day), training logs (the coach can add weigh-ins, lifts and sessions a client sent another way, e.g. WhatsApp), check-ins, notes, your weekly actions, photos, delete client. Contact details (optional email and phone) stay hidden until "show"; an overdue check-in offers "Remind on WhatsApp" (or "Copy message" without a phone). |
| AI Program Builder | `/program-builder` | AI draft of a weekly program for the coach to edit, save or assign; or start from one of the coach's templates (no AI). Save any program as a template; rename and delete them under "Your templates". |
| Check-ins | `/check-ins` | AI-summarised inbox with flags; summaries can be retried. |
| Check-in questions | `/check-ins/form` | The coach's own form: reword, reorder, add (1–5 scale, number, short text, yes/no) or remove questions; reset to the default five. |
| Account settings | `/account` | Your logo for client pages, change password, log out of all devices, export all data (zip of CSVs), delete account. |
| Client pages (no login) | `/check-in/:token`, `/log/:token`, `/program/:token` | Weekly check-in form, training log (+ photos when enabled) and assigned program, each headed with the coach's name and logo. Built for phones: each page loads on its own (about 130 KB). |
| Admin (founder) | `/admin/invites`, `/admin/signups`, `/admin/coaches`, `/admin/ai-usage`, `/admin/feedback` | Invites, landing-page beta sign-ups, password resets, AI usage, tester feedback. |
| Terms / Privacy / Support | `/terms`, `/privacy`, `/support` | Draft wording for professional review. |

## Running it locally

Needs Node.js (LTS), pnpm 10 and a MySQL-compatible database (MySQL 8 or MariaDB).

```sh
pnpm install
pnpm db:migrate   # apply the database migrations in drizzle/
pnpm dev          # http://localhost:3000
```

To see the app with realistic data, sign up (create an invite first with
`pnpm beta:invites create --label "Me"`), then load the labelled sample roster into your account:

```sh
pnpm sample:load --email you@example.com
```

It adds 9 fictional clients (4 need you this week), their programs, check-ins, one client's logged
lifts for "Program vs logged", and a sample template. Clients → **Start fresh** removes it all.

`pnpm check` typechecks, `pnpm test` runs the tests, `pnpm build` produces the production bundle
and `pnpm start` runs it (Express serves `dist/public`).

`pnpm test:db` runs the data-isolation tests against a real database: `TEST_DATABASE_URL`, or your
`DATABASE_URL` with `_test` added to the database name (create it first, e.g.
`CREATE DATABASE coachos_test`). It refuses any database whose name doesn't end in `_test`, applies
the migrations, and removes everything it adds. Run it before every deploy.

**Hosting:** see [DEPLOY.md](DEPLOY.md) (hosting choice, production settings, backups and a
test restore) and [FIRST_RUN_CHECKLIST.md](FIRST_RUN_CHECKLIST.md). The Docker image applies
migrations on start (`node scripts/migrate.mjs`, also `pnpm db:migrate:prod`), and the admin
helpers are bundled as `node dist/scripts/manage-beta-invites.js`, `node dist/scripts/set-admin.js`
and `node dist/scripts/load-sample-data.js`.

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
| `RESEND_API_KEY`, `EMAIL_FROM`, `APP_URL` | Optional. "Forgot password?" by email through Resend. `EMAIL_FROM` is a sender on a domain verified at Resend; `APP_URL` is the public address used in reset links (required in production, so a forged Host header can't redirect them). Without them the link is hidden and the founder resets passwords in Admin → Coaches. |
| `ALERT_WEBHOOK_URL` | Optional. A Slack or Discord "incoming webhook" address. Unexpected errors and a failing database health check post a short note there (at most one per kind every 15 minutes; never client details or request contents). |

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

## How "This week" decides

Fixed rules in `server/attention.ts` (no AI, so no cost and nothing hidden). Each signal shows the
data behind it:

| Signal | Rule | Weight |
| --- | --- | --- |
| No check-in yet | New client, none after 5 days (high after 10) | medium / high |
| Check-in overdue / gone quiet | Last check-in 8+ days ago (high at 14+) | medium / high |
| Pain or a niggle | Latest check-in (last 10 days) says anything except a clear "none / no / n/a / all good", even "knee felt fine", so nothing slips through | high |
| Missed sessions | Under 70% of their days per week (high at 0) | medium / high |
| Low energy / poor sleep | 2/5 or lower | medium |
| Sessions dropping | Fell three check-ins running, by 2+ overall | medium |
| Check-in flagged | AI or rule flag not explained by the above | medium |
| Missed program days | Last week's logged lifts covered under 70% of the assigned program's days (clients who log only; not when the check-in already said so) | medium |
| Asked for help, not read yet, energy sliding, no program assigned (any client), same program 6+ weeks, stopped logging (14–60 days) | — | low ("If you have time") |

**Custom check-in questions:** the five standard questions keep their ids and answer keys, so
the flag rules, AI summary and "This week" signals keep working when a coach rewords or reorders
them (their type can't change). If a coach removes one, or a client leaves it blank, the checks
that need it show "Not enough data" instead of guessing.

**Coach logs:** weigh-ins, lifts and sessions the coach enters are marked as theirs; the client's
log page labels them and can't change them. A session tied to a program day counts in "Program vs
logged".

**Program vs logged:** each day a client logged lifts counts for the assigned program day it shares
the most exercises with (`server/plannedVsDone.ts`); other days show as "other sessions". Days named
after a weekday are "missed" once that day has passed; numbered days only at the end of the week.

**Reminders:** for an overdue check-in, "Remind on WhatsApp" opens a `wa.me` link on the coach's
device with a ready-made message and the client's check-in link; the coach presses send. Phone
numbers are optional, stored in international form (`+447700900123`), and never sent to the AI.

**Import and export:** CSV import takes name, goal, experience level and sessions per week (email,
phone, equipment and notes optional), checks every row in the browser and again on the server, and
adds only the rows that pass. `GET /api/export` (logged-in coach, 10 an hour) returns a zip of CSVs;
private link tokens and photos are left out, and text that could run as a spreadsheet formula is
prefixed with an apostrophe (removed again on import).

**AI on top:** the rules decide who is in the queue and why. When the coach opens "Suggested
message", Gemini rewrites that client's next step and message from the same signals (initials
only, never names; client text is marked as untrusted; admin reasons such as "no program" or "not
read yet" are marked coach-only and kept out of the client's message; any initials the model writes
are swapped back to the first name). The rule-based text shows at once and
stays when AI is off, over the limit or failing, and the AI never overwrites what the coach has
started typing. Each draft is one "message" request: 40 per coach per day, shown separately in
Admin → AI usage.

The week starts on Monday (server time zone, `TZ`). Marking a client Done or Not needed also marks
the check-ins the coach saw as read; if a newer check-in arrived in the meantime the action is
refused so it can't be skipped unseen. Actions are kept per client as the coach's own record.

## Design and phones

Dark navy, white text, electric lime, soft grey, Inter and rounded cards throughout. Every screen
was checked at 375px wide: no sideways scrolling, and below the desktop layout every button, field,
tab and standalone link is at least 44px (fields use 16px text so iPhones don't zoom). The coach's
logo (Account settings) is re-saved as a small WebP; SVG isn't accepted.

## AI, privacy and cost

AI calls go to Google Gemini (`server/ai.ts`) with an explicit output-token ceiling. Only client
initials (never names or emails), goals, training details, injury notes, coach instructions,
check-in answers and the "This week" reasons are sent; photos and training logs never are. Every request is counted per day in
Admin → AI usage.

## Beta hardening

- AI allowances are kept in the database, so restarts and new IP addresses don't reset them:
  12 program drafts, 60 summaries and 40 "This week" message drafts per coach per day (a client's check-in counts towards their
  coach; over the limit it is saved as "summary pending"), plus a ceiling on model calls per day
  for everyone (`AI_DAILY_CALL_LIMIT`, default 600). Set a spend cap at Google as well.
- In-memory limits for logins, public forms (check-ins: 5 per link per hour from any address),
  training logs and photo uploads. Client IPs come from `X-Forwarded-For` only through `TRUST_PROXY`.
- Times are stored and read in UTC; `TZ` only decides what "today" is.
- Public program links show the program, the client's first name and goal, and the coach's name —
  never coach notes.
- Sign-up requires a valid, single-use invite; signing up with an existing email doesn't use it.
- Sessions last 7 days. "Log out" ends that session on the server; password change, founder reset
  and "Log out of all devices" end every session. Logins are limited per IP (10 per 15 minutes)
  and per account (20 per hour).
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
