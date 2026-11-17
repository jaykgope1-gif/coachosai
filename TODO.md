# CoachOS AI (Beta) — outcome checklist

## Original MVP outcomes

- [x] **Dashboard**: a list of 8–10 example clients, each with On track / Needs attention / At risk status, plus an "At-risk clients" alert panel showing who has gone quiet or missed check-ins. Realistic sample data is clearly labelled "Sample data", and no fake testimonials, user numbers or results appear anywhere.
- [x] **Client Profile**: one page containing goals, workout history, weekly check-in history, a progress chart and a coach notes box.
- [x] **AI Program Builder**: the coach picks a client, clicks Generate and a real AI model produces a draft; every exercise, set and rep is editable; the coach can save and assign it. AI drafts, the coach has final say.
- [x] **Check-ins**: an inbox of check-ins with live AI-generated summaries and flags, plus a shareable five-question public form that feeds the inbox.
- [x] **Login / Sign up**: email + password with a one-click demo account.
- [x] **Design and responsiveness**: dark navy, white text, electric lime, soft grey, Inter, rounded cards and responsive laptop/phone layouts; header reads "CoachOS AI (Beta)".
- [x] **Scope discipline**: no payments, billing, nutrition, messaging, native apps, video, integrations, admin panels, teams or extra settings pages.
- [x] **No dead buttons and no placeholder text**: controls perform their intended action and there is no lorem ipsum.

## Weekly attention queue ("This week")

- [x] **Home screen is "This week"**: clients ranked Needs you first / This week / If you have time, each with the evidence behind every reason.
- [x] **What to do**: a suggested next step and an editable message with the client's real check-in or log link.
- [x] **Coach's record**: Done / Next week / Not needed (with reasons and an optional note), undo, history on the client profile.
- [x] **Can't skip a new check-in**: handling is refused if a newer check-in arrived; a check-in after handling reopens the client.
- [x] **AI on top**: opening a suggested message asks Gemini for a personal next step and message (own 40/day allowance); rule text is the fallback.
- [x] **Nothing slips through**: any pain text other than a clear "none" is flagged; "no program assigned" shows for every client.
- [x] **Fewer false alarms**: "nothing specific" help requests no longer flag.

## Phase 2: core coach features

- [x] **Planned vs done**: assigned program against logged lifts, last week and this week so far, on This week cards and the client profile; "Missed program days" signal for clients who log.
- [x] **CSV import**: template download, preview with per-row errors and warnings, adds only valid rows (checked again on the server).
- [x] **Export all data**: zip of CSVs (clients, check-ins, logs, programs, program exercises, notes, weekly actions), no link tokens, formula-safe.
- [x] **WhatsApp reminder**: optional phone (international form); overdue check-ins get "Remind on WhatsApp" (wa.me, coach presses send) or "Copy message".
- [x] **Contact details optional**: email and phone never required on add, edit or import; hidden until the coach chooses to show them.

## Phase 3: more coach features

- [x] **Program templates**: save any program (or the draft in the builder) as a template, start a new program from one with no AI call, rename and delete.
- [x] **Coach logs**: add/edit weigh-ins, lifts and sessions for a client (WhatsApp results); sessions can count for a program day; clients can't change coach entries.
- [x] **Custom check-in questions**: per-coach form with 1–5 scale, number, short text and yes/no; default five kept; consent, honeypot and limits unchanged; signals and AI still work, with "Not enough data" when a standard question is missing.
- [x] **Password reset by email**: Resend (`RESEND_API_KEY`, `EMAIL_FROM`, `APP_URL`), hashed single-use 30-minute links, rate-limited, same answer whether or not the account exists; hidden when not configured (founder reset stays).

## Phase 4: display and design

- [x] **Landing page** at `/`: headline, three benefits, This week picture with labelled fictional clients, "Join the beta" sign-ups (consent, honeypot, rate limit; Admin → Beta sign-ups), Log in, legal footer; no testimonials, counts or results.
- [x] **Clients page**: "Needs you this week" count first, then search and sorting; status reasons always in words and consistent with This week.
- [x] **Client profile tabs**: Overview · Training · Check-ins · Notes.
- [x] **Client pages**: coach name and optional logo (Account settings; validated, re-encoded); program page cleaned up; pages load on demand (about 130 KB for a client).
- [x] **Mobile**: all 27 screens at 375px: no sideways scrolling, 0 targets under 44px, bottom nav and one-thumb forms checked; floating Feedback button moved into the header.
- [x] **Sample data**: 4 clients need you, planned vs done (Priya), a sample template; `pnpm sample:load`.

## Hardening outcomes

- [x] **P0 rate limits**: all program-generation, check-in-summary/regeneration, demo-login, login, public-form-read and public-form-submit paths are limited by coach/IP or token/IP, with a friendly `TOO_MANY_REQUESTS` message; the demo is capped at 20 entries/IP/day. Limiter is single-container in-memory and is not yet distributed.
- [x] **P0 public form safety**: answer text is capped at 500 characters; the form has a blank honeypot field and requires consent with the line "Your coach will see these answers."; token/IP submission limits are enforced.
- [x] **P0 invite/auth hardening**: sign-up requires `COACHOS_INVITE_CODE`; cookie flags remain `httpOnly`, `Secure`, `SameSite=None`; password comparison is constant-time; login attempts are throttled; the server refuses to start without a 32+ character session secret. The protected secret card was cancelled, so production remains blocked until configured.
- [x] **P0 untrusted AI input**: check-in free text is delimited as untrusted data, prompts instruct the model to ignore embedded commands, output is validated, and the UI renders summaries as text.
- [x] **P0 coach-review warning**: Program Builder visibly says, "AI draft for coach review. Check injuries and contraindications before assigning."
- [x] **P1 real-coach testing**: Dashboard Add client, Profile Edit client, and confirmed Start fresh remove sample rows; new clients are coach-scoped and keep a public check-in token.
- [x] **P1 assigned links**: assigning a program creates an unguessable read-only `/program/:token` page with copy-link and print actions; the link exposes only assigned program content.
- [x] **P1 relative sample dates**: seeded dates are derived from current time via `daysAgo`, keeping statuses realistic on each reseed.
- [x] **P1 feedback**: AppShell includes a pre-filled email feedback link without adding a screen.
- [x] **P2 cleanup**: unused AWS SDK, animation/theme/carousel/calendar/OTP/command/drawer dependencies and their unused starter wrappers were removed; dead OAuth files and the stray backup were already absent.
- [x] **P2 tests/build**: `pnpm check`, `pnpm test` (5 tests), and `pnpm build` pass. Tests cover status derivation, password/login-token behavior, rate limiting and AI output validation.

## Remaining delivery blockers / honest limits

- [ ] **Production live URL**: publication confirmation is pending from the earlier publish card, and production now also requires a protected session secret. The current verified URL is the Cloud Preview, not a confirmed published deployment.
- [ ] **Cost in dollars**: the platform model route did not return usable pricing metadata in the available environment, so only call caps can be stated honestly (up to 1,560 AI calls per coach per 30-day worst-case cap across program + summary limits; typical use should be far lower).
- [ ] **Distributed abuse controls**: move limiter state to a shared store before deploying multiple app instances.
