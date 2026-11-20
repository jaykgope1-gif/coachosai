# Security and privacy (audit of 19 November 2026)

A full audit against a vibe-coding checklist (secrets, database, login, input, abuse, errors,
dependencies, POPIA, backups, headers, unhappy paths, launch). **No critical problems were found
in the app's own code.** What was found and fixed:

| Finding | Risk | Fix |
| --- | --- | --- |
| Check-in form sent "consent" for the client; check-ins hold health information and go to Google Gemini for a summary | High (POPIA) | Real, unticked consent box before every check-in; server still refuses without it |
| 18 known vulnerabilities in packages the live app runs (101 incl. developer tools) | High | All updated: 0 known vulnerabilities |
| A failed database query wrote its values (client names, notes, injuries) to the server log | Medium (POPIA) | Values, emails and private-link codes are hidden in logs |
| Content Security Policy only covered framing | Medium | Full policy in production: scripts and API calls only from CoachOS |
| No rate limit on sign-up, feedback, program pages; no burst limit on AI | Low | Limits added (see README "Beta hardening") |
| Login answered faster for unknown emails | Low | A password is always checked |
| Two simultaneous "Assign" taps could leave two programs assigned | Low | One database transaction (tested) |
| No `.env.example`; 28 unused packages and 47 unused files | Low | Added; removed |
| Dockerfile copied a folder that no longer exists | (found during fixes) | Fixed; production image built and tested |

Already in good shape: no secrets in code or git history; every coach query scoped to the coach
(real-database tests); scrypt passwords; 7-day sessions with real logout; zod input checks; no
unsafe HTML; photo uploads decoded, re-encoded and stripped of metadata; AI daily allowances and
token ceilings; friendly errors without stack traces in production; HttpOnly + Secure + SameSite
cookies; no open CORS; HSTS; daily backups with a tested restore.

Added after the audit: the public landing page's "Request beta access" form has a rate limit, a hidden
anti-bot field, a consent box and a Privacy-page entry; requests are founder-only, deletable, deleted
with the coach's account, never sent to the AI, and alerts carry no personal details.

## Still to do outside the code (founder)

1. Move Gemini to the paid tier and set a budget alert (Google may use free-tier data).
2. Register an Information Officer with the Information Regulator (POPIA).
3. Lawyer review of Terms and Privacy (the [bracketed] parts).
4. Remove test coaches and test clients from the live database before inviting coaches.
5. Optional: crash alerts via `ALERT_WEBHOOK_URL` (free Discord or Slack webhook).

## Checklist before every launch or big change

**Code and secrets**
- [ ] `pnpm check`, `pnpm test`, `pnpm test:db` and `pnpm build` pass.
- [ ] No keys or passwords in the code; new settings in `.env.example` (names only) and DigitalOcean (encrypted).
- [ ] `pnpm audit --prod` shows no high or critical issues.

**Data and permissions**
- [ ] New server features use `protectedProcedure` and filter by the logged-in coach.
- [ ] New public pages return only the fields they need (with a test pinning them).
- [ ] New personal data is on the Privacy page, with consent if it's health-related, and stays out of logs.
- [ ] Database changes are safe migrations; take a backup before merging.

**Abuse and money**
- [ ] New AI calls have a token ceiling and count towards the daily allowance.
- [ ] New public forms have a rate limit.
- [ ] Payments (when added) are confirmed only by a signed webhook; duplicate events are ignored.

**After deploying**
- [ ] `/api/health` shows `ok`.
- [ ] Log in, open a client, send a test check-in, check the runtime logs for errors.
- [ ] Confirm today's backup exists.
