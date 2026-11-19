# Code and product review (19 November 2026)

A review of `main` at `d7ce757`, before the private beta with 3–5 coaches. Line numbers refer to
that commit. **High** = fix before coaches rely on it, **Medium** = fix soon, **Low** = fine for
the beta, revisit later. The last column says what this pull request did about it.

Checked on: a local MySQL 8.0 database (`pnpm test:db`, 6/6 passing), the full test suite, and
the running app in a browser at desktop and phone widths.

## What is already in good shape

- **Coach data isolation.** Every coach query is filtered by the logged-in coach (`server/db.ts`
  `getClientRow`, `listCheckIns`, `markCheckInsRead`, `deleteLogAsCoach`, …), and the real-database
  tests prove one coach can't read or change another's clients.
- **Client links** are 24–32 random characters, can be revoked, never show coach notes or a client's
  full name, and are rate limited per link.
- **AI safety.** Only initials go to Gemini; client text is fenced off as untrusted; AI output is
  shown as plain text (no raw HTML anywhere); fixed rules can raise a flag the AI missed.
- **Check-ins can't be lost.** Answers are saved before the AI runs, repeats within 30 minutes are
  ignored, and unsent answers stay on the client's phone.
- **Logins and sessions** use scrypt, signed cookies (`SameSite=Lax`, `Secure`), real logout and
  "log out everywhere".

## 1. Security and privacy

| Rating | Where | Problem | Why it matters | This PR |
| --- | --- | --- | --- | --- |
| Medium | `server/ai.ts:305-311`, `:401-404` | Injury notes and the client's own words about pain go to Gemini on the **free tier**, where Google may use them to improve its products. It is disclosed on the Privacy page. | Health information is "special personal information" under POPIA. Coaches and clients may not expect it to train Google's models. | Not changed (a business decision). Advice: move to the paid Gemini tier before real clients' injury details go through it. |
| Low | `server/ai.ts:304-314` | Whatever a coach types in goal, injury notes and "anything to focus on" is sent as written; a full name typed there would reach Google. | Undoes the initials-only rule by accident. | Added a one-line reminder under the Program Builder brief. |
| Low | `server/routers.ts:251-252` | Login answers faster when the email has no account (no password hash is checked). | Someone could find out which emails are coaches. Minor for an invite-only beta. | Not changed. |
| Low | `server/routers.ts:250`, `server/limits.ts:38` | 20 wrong passwords an hour for one email, from anywhere, locks that coach out for an hour. | A nuisance attack on a known coach email. | Not changed; acceptable for the beta. |
| Low | `server/limits.ts:41` | Rate limits live in memory and reset on every deploy. | Already known (LAUNCH_AUDIT). | Not changed. |
| Low | `server/routers.ts:879`, `:353` | Public program links and feedback have no rate limit. | Tokens can't be guessed and feedback needs a login, so the risk is small. | Not changed. |
| Low | `client/index.html:489-493` | Google Fonts loads on client pages, so Google sees the client's IP address. | Small privacy leak; also an extra download. | Not changed. Could self-host Inter later. |

## 2. Bugs and reliability

| Rating | Where | Problem | Why it matters | This PR |
| --- | --- | --- | --- | --- |
| **High** | `server/routers.ts:161-166`, `client/src/pages/ProgramBuilder.tsx:200-206`, `:220-225`, `server/ai.ts:261-275` | The server requires every training day to have a "focus", but **Add training day** leaves it empty and the AI sometimes returns it empty. AI text can also be longer than the server allows (notes 300, reps 40 characters, 20 exercises a day, 7 days). Saving then fails with "Please fill in focus." | A coach builds a program and can't save or assign it, with a message that doesn't say where the problem is. | **Fixed**: focus is optional, AI drafts are trimmed to the limits, the editor stops at the limits, and the save button says exactly what's missing. Tests added. |
| **High** | `client/src/pages/ClientCheckIn.tsx:261-282`, `server/routers.ts:43-44` | The two text boxes have no length limit or counter, but the server refuses more than 500 characters, so a long answer about an injury is rejected after the client taps Send. | Fails exactly when a client has the most to say. | **Fixed**: 500-character limit in the box with a counter near the end. |
| Medium | `client/src/lib/format.ts:12-23` | "Today" / "Yesterday" counts 24-hour blocks, not calendar days: a check-in at 9pm shows as "Today" at 8am next morning. | Coaches misjudge how recent a check-in is. | **Fixed** (calendar days in the coach's time zone). Tests added. |
| Medium | `client/src/lib/format.ts:25-30`, `ClientProfile.tsx:314`, `ClientLog.tsx:295` | Log dates like `2026-11-19` are read as midnight UTC, so in a time zone behind UTC they show as the day before. | Harmless in South Africa today; wrong for any coach or client abroad. | **Fixed**. |
| Medium | `client/src/pages/ProgramBuilder.tsx` | An unsaved AI draft and its edits are lost if the coach clicks away. | Lost work. | Partly: warns before closing or reloading the tab, or switching client, with unsaved changes. Clicking another page in the app isn't guarded yet (needs a router change). |
| Low | `server/db.ts:861-893` | Every "Save draft" adds a new program row instead of updating the draft. | Old drafts pile up (only the newest shows). | Not changed. |
| Low | `server/db.ts:870-888` | Assigning a program unassigns the old one and inserts the new one outside a transaction. | Two simultaneous assigns could leave two "assigned"; the button is disabled while saving, so very unlikely. | Not changed. |
| Low | `server/ai.ts:12`, `:170-185` | Worst case a program draft takes ~90 s (two 45 s attempts). | The coach waits with a spinner. | Not changed. |

## 3. Coach experience

| Rating | Where | Problem | Why it matters | This PR |
| --- | --- | --- | --- | --- |
| **High** | `client/src/pages/ClientProfile.tsx:265-272` | **Revoke old link** acts on one tap with no confirmation, and switches off both the check-in and the training log link. It sits beside the copy buttons. | One mis-tap silently breaks the links a client already has; the coach finds out when the client complains. | **Fixed**: moved into a "Share with client" menu with a confirmation that explains what happens. |
| Medium | `client/src/pages/Dashboard.tsx:271-322` | The dashboard opens with four number tiles; the at-risk list has no clear action, and unread or flagged check-ins aren't shown. | The coach has to work out what to do first. | **Fixed**: "Needs attention today" at the top with one action per row. |
| Medium | `server/db.ts:369-377`, `Dashboard.tsx:93`, `:236-241`, `ClientProfile.tsx:311-312` | New clients show "0%" adherence and "0/3", and pull the average down. | Looks like the client is failing before they've started. | **Fixed**: "—" with "Waiting for first check-in"; excluded from the average. |
| Medium | `client/src/pages/ClientProfile.tsx:248-284` | Five buttons of similar weight at the top of the profile. | Hard to see the main action on a phone. | **Fixed**: one primary button, a share menu, and Edit client. |
| Medium | `client/src/components/AppShell.tsx:163-177` | On phones the Account link and admin icon sit after the log-out button and squash the header; Account isn't in the bottom bar. | Messy, and Account is hard to find. | **Fixed**: four-tab bottom bar (Dashboard, Programs, Check-ins, Account). |
| Low | `client/src/pages/Dashboard.tsx:126-133` | First steps 3–5 never tick themselves. | The checklist never finishes. | Not changed. |
| Low | `client/src/pages/ProgramBuilder.tsx:616-633` | With no clients, Program Builder says "Choose a client" with nothing to choose. | Dead end for a new coach. | **Fixed**: points to Add client. |
| Low | `client/src/components/AppShell.tsx:202-204` | Unread check-ins on phones are a red dot only. | Colour-only signal. | **Fixed**: shows the count. |

## 4. Client experience on phones

| Rating | Where | Problem | Why it matters | This PR |
| --- | --- | --- | --- | --- |
| **High** | `client/index.html:479-481` | `maximum-scale=1` stops pinch-to-zoom on Android. | Clients with poor eyesight can't enlarge the form (a WCAG failure). | **Fixed**: zoom allowed; inputs are 16px so iPhones don't jump-zoom when typing. |
| Medium | `ClientCheckIn.tsx:43`, `:163`, `:312-314` | Scale labels and the coach's name are 11px. | Hard to read outside on a phone. | **Fixed**: larger text, coach shown at the top. |
| Medium | `ClientCheckIn.tsx:292-299` | The Send button is below the fold until the very end. | Clients unsure how to finish. | **Fixed**: sticky Send bar. |
| Low | `ClientCheckIn.tsx:137-149` | "Submit another check-in" right after sending invites accidental duplicates. | Coach gets two check-ins. | **Fixed**: made a quieter link. |

## 5. Performance

| Rating | Where | Problem | Why it matters | This PR |
| --- | --- | --- | --- | --- |
| Medium | `client/src/App.tsx:4-18` | Every page is in one 948 KB script (270 KB compressed), so a client opening a check-in link downloads the whole coach app, charts included. | Slow first load on South African mobile data. | **Fixed**: pages load on demand; the check-in page now downloads far less. |
| Low | `server/_core/vite.ts:64` | Fingerprinted files aren't cached by the browser, so each visit re-checks them. | Slower repeat visits. | **Fixed**: cached for a year (safe because file names change on every build). |
| Low | `drizzle/schema.ts:88-127` | No indexes on `clients.coachId`, `checkIns.clientId`, `programs.clientId`. | Irrelevant at beta size; matters at a few thousand check-ins. | Not changed (would need a migration). Add before growing past the beta. |
| Low | `server/db.ts:379-405`, `:504-508` | The dashboard reads every check-in of every client each minute; the client page reads all check-ins. | Same as above. | Not changed. |

## 6. Code quality and tests

| Rating | Where | Problem | Why it matters | This PR |
| --- | --- | --- | --- | --- |
| Medium | — | No front-end tests; the display rules (adherence, dates, status) were untested. | Display bugs slip through. | Display rules moved into small tested helpers. |
| Low | `ClientProfile.tsx`, `ProgramBuilder.tsx` | ~640 lines each with long inline styles; badges duplicated in `CheckIns.tsx:82-104` and `ClientProfile.tsx:476-488`. | Harder to change safely. | Badges and skeletons shared. |
| Low | `TODO.md` | Out of date (mentions a demo button, `SameSite=None`, 5 tests). | Misleading. | Not changed. |
| Info | `client/src/index.css:292` | The grey text token already passes WCAG AA (7.1:1 on cards). What fails is placeholder text (3.9:1) and 58 places with 10–11px text. | Readability. | **Fixed**: placeholders above 4.5:1, small text raised to 12px, grey nudged lighter. |
