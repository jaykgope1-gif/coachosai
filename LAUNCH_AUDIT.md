# Launch-readiness audit (updated 30 October 2026)

Compared with the first audit. Ratings are **risk**: 🔴 High = blocks real coaches,
🟠 Medium = fix soon or before inviting coaches, 🟢 Low = fine for a 3–5 coach private beta.
"Verified" means tested on the running app or by automated tests (71 passing).

## 1. Security

| Item | Before | Now | Evidence / notes |
| --- | --- | --- | --- |
| One coach seeing another's data | 🟢 | 🟢 | Every query is scoped to the coach; tests for clients, logs, photos, deletes. |
| Admin pages protected | 🟢 | 🟢 | Server-side checks on pages and data; re-tested logged-out → 401. Password reset and AI usage are admin-only. |
| Secrets in code or git | 🟢 | 🟢 | `.env` ignored; scan of all tracked files found 0 secret values. |
| Input validation | 🟢 | 🟢 | Validated on the server everywhere, incl. training logs, photo type/size, consent. |
| Rate limits bypassable with a fake header | 🔴 | 🟢 | Fixed with `TRUST_PROXY`; re-tested: 11th try blocked even with a new fake IP each time. Connection check helps set it after deploying. |
| Sessions / logging out | 🟠 | 🟢 | Log out of all devices; password change and founder reset end other sessions. |
| Rate-limit counters reset on restart | 🟠 | 🟠 | Still in memory. Acceptable for one small server; move to the database before scaling. |
| Extra hardening (2-factor login, strict browser security headers) | — | 🟢 | Not present; reasonable to leave for a small invite-only beta. |

## 2. Backups and recovery

| Item | Before | Now | Notes |
| --- | --- | --- | --- |
| Database backups | 🔴 | 🟠 | Plan chosen (managed MySQL with automatic daily backups and point-in-time restore) and DEPLOY.md has backup, restore and **test-restore** steps. Becomes 🟢 only once hosted and one test restore is done. |
| Photos | — | 🟢 | Switched off; their backup must be decided before enabling. |

## 3. Error handling and logging

| Item | Before | Now | Notes |
| --- | --- | --- | --- |
| AI fails during a client check-in | 🔴 | 🟢 | Answers are saved first; "summary pending" + retry (tested). |
| AI fails in the program builder | 🟢 | 🟢 | Clear "try again in a minute" message. |
| Database down | 🟠 | 🟢 | `/api/health` checks the database (503 when down); users see a next step, not technical text. |
| Would you find out? | 🔴 | 🟠 | Unexpected errors are logged with context; uptime monitor steps are documented but **not set up yet** (needs hosting). |
| Crash screen | 🟠 | 🟢 | Friendly page with reload, dashboard link and support email. |

## 4. Privacy

| Item | Before | Now | Notes |
| --- | --- | --- | --- |
| Data sent to Google Gemini | 🔴 | 🟠 | Only initials (never names/emails) plus training details and check-in answers; photos and logs never sent. Still on the **free tier**, where Google may use data to improve products; moving to paid is a few steps (Phase 4). |
| Client names to AI | 🟠 | 🟢 | Initials only (tested). |
| Deleting data | 🔴 | 🟢 | Delete client and delete account remove everything, including logs and photo files (tested on the real database). |
| Client emails | 🟠 | 🟢 | Optional, hidden by default; beta notice asks for first names or initials only. |
| Privacy policy | 🔴 | 🟠 | Plain-English draft covering storage, Gemini, photos, deletion and contact; needs a professional review and the [bracketed] details. |
| Progress photos | — | 🟢 | Built with consent, 18+, metadata removal, private storage and expiring links; **off** until the items above are done. |
| Local debug recorder | 🟢 | 🟢 | Removed with the other Manus leftovers. |

## 5. Missing basics

| Item | Before | Now | Notes |
| --- | --- | --- | --- |
| Password reset | 🔴 | 🟢 | Founder reset (temporary password, shown once, never logged). Self-service email reset can wait. |
| Terms, privacy pages | 🔴 | 🟠 | Drafts live and linked everywhere; need professional review. |
| Support contact | 🟠 | 🟢 | Support page; one-place `SUPPORT_EMAIL`; shown on login and errors. |
| Change password | 🟠 | 🟢 | Account settings. |
| Email verification | 🟢 | 🟢 | Single-use invites stand in for it during the beta. |
| Wasted invites | 🟢 | 🟢 | Fixed and tested. |
| New-coach guidance | — | 🟢 | First-steps checklist and clearer empty states. |

## 6. Cost risks

| Item | Before | Now | Notes |
| --- | --- | --- | --- |
| Fake-header bypass of AI limits | 🔴 | 🟢 | Fixed (see Security). |
| Seeing spend early | — | 🟢 | Admin → AI usage: daily requests, tokens and estimated cost. |
| Spending cap at Google | 🟠 | 🟠 | Free tier can't bill you; before paid tier, set the AI Studio spend cap and a Cloud budget alert (Phase 4 steps). |
| Limits reset on restart | 🟠 | 🟠 | Same as Security; worst case is still small (about $0.50 per coach per day at the caps). |

## 7. New since the first audit

| Item | Rating | Notes |
| --- | --- | --- |
| Code not on GitHub | 🔴 | Hosting deploys from GitHub. 16 commits exist only on this laptop. |
| Docker image never built | 🟠 | Docker isn't installed here; the production setup was rehearsed without Docker. The first host build is the real test (FIRST_RUN_CHECKLIST). |
| Tested on MariaDB, hosting uses MySQL 8 | 🟠 | Code handles both (JSON fix); first-run checklist re-checks every flow on the real host. |
| Automated tests use stand-ins for the database | 🟢 | Key flows were also verified by hand on the real local database. |

## Honest estimate

- **The app itself (code and features): about 90% ready** for a 3–5 coach private beta.
- **Overall, including hosting, legal review and billing: about 75%.** The remaining work is
  mostly setup and paperwork, not building.

## Still blocking real coaches (in order)

1. **Put the code on GitHub** (private) — needed to deploy.
2. **Deploy using DEPLOY.md** and tick every box in **FIRST_RUN_CHECKLIST.md**, including the
   `TRUST_PROXY` connection check and an uptime monitor.
3. **Confirm backups and do one test restore.**
4. **Have Terms and Privacy reviewed** and fill in the [bracketed] items (operator, host, backup
   retention, Gemini tier, rights).
5. **Decide on Gemini**: move to the paid tier with a spend cap and budget alert, or keep the free
   tier and say so clearly on the Privacy page.

## Can wait until after the first coaches
Self-service password reset by email, 2-factor login, rate limits stored in the database,
pound units, offline logging, coach notifications, progress photos (keep off), and the
remaining wording polish.
