# CoachOS AI (Beta) — Product Status Report

**Prepared:** 9 October 2026  
**Reviewed code:** `main` at `4a79166` (`Prepare controlled beta onboarding and invites`)  
**Product name used in this report:** **CoachOS AI**. Standardize the product name on this spelling; do not alternate between CoachOS and CoachFlow until a deliberate rename is made.

## Bottom line

CoachOS AI is a **real, working MVP for a supervised private beta**. It is not a mockup: accounts, sessions, database writes, coach-scoped client data, AI calls, check-in submissions, program saving, and share links are implemented.

It is **not ready for a public launch** and the production URL is not currently confirmed healthy. The current Preview responds on port 3000, but the published deployment is failed. The server intentionally refuses to start when it cannot receive a protected session secret of at least 32 characters. This is the immediate deployment blocker, not a frontend login-flow problem.

The product can be tested by a small group only after the production secret is correctly loaded, the database migrations are confirmed in the published environment, and the five-minute beta workflow is smoke-tested from the real public URL. The commercial question is still unanswered: there are no paying coaches, revenue, testimonials, or retention data.

## 1. Feature inventory

### Product shell and navigation

- **What it does:** Provides the CoachOS AI wordmark, desktop left rail, mobile header, and mobile bottom navigation. The three destinations are **Dashboard**, **AI Program Builder**, and **Check-ins**. It also shows the signed-in coach, unread check-in count, Log out, and a pre-filled **Send feedback** email link.
- **Status:** **Fully working** for the implemented beta scope.
- **Limitations:** There is no settings page, profile management, password reset, email verification, billing, team management, or admin area. Those are intentionally out of scope for the MVP.

### Login and sign-up — `/login`

- **What it does:** Supports email/password login, invite-code-gated sign-up, password validation, one-click demo login, session refresh, and redirect to the Dashboard after authentication. The sign-up screen includes the anonymized-data warning.
- **Status:** **Fully working in Preview/local when the required environment is available.** The current automated checks cover password hashing and signed session behavior.
- **Limitations and risks:**
  - Production is currently blocked because the published container did not receive a usable `APP_SESSION_SECRET`/accepted platform alternative of 32+ characters.
  - Sign-up requires a valid single-use beta invite code. There is no self-service invite page.
  - There is no password reset, email verification, account recovery, or account deletion flow.
  - The demo account is shared. It is suitable for showing the product, not for private client data.
  - Login attempts are rate-limited in memory, so the protection resets on process restart and is not suitable for multiple instances.

### Dashboard — `/dashboard`

- **What it does:** Shows the coach's roster, the counts for **At risk**, **Needs attention**, **On track**, and average adherence. It surfaces a clickable alert panel for clients who have gone quiet, missed check-ins, or have another derived risk signal. Each roster row shows goal, experience level, sessions per week, adherence, last check-in timing, unread check-ins, and status.
- **Status:** **Fully working** for the current data model.
- **Data behavior:** Status is derived server-side from check-in recency, consecutive missed check-ins, latest flag, and session adherence. It is not a hardcoded label.
- **Other working controls:** Add client, Build a program, Start fresh, refresh/retry on load errors, and clickable client rows.
- **Limitations and risks:**
  - The initial roster is nine seeded example clients labelled **Sample data**. Their data is not real customer data.
  - The Add Client form requires an email address, while beta instructions say testers should not use client email or other personal information. This is a real beta usability/privacy mismatch that should be fixed before inviting real testers.
  - There is no bulk import, CSV import, bulk edit, archive, delete-one-client, search, or pagination.
  - Start fresh permanently removes all sample clients and their related rows for that coach. It is confirmed in the UI but has no undo.

### Client Profile — `/clients/:id`

- **What it does:** Shows the client's status, goal, experience, sessions per week, adherence, sessions completed, last check-in, current weight/key metric, progress chart, workout history, check-in history, coach notes, latest draft, and assigned program. It provides Copy check-in link, Build a program, Edit client, Save notes, Copy client link, Open read-only page, and print-oriented program sharing.
- **Status:** **Fully working** for stored fields and displayed history.
- **Limitations and risks:**
  - The profile displays workout sessions and progress points, but there is no coach-facing form for manually logging a new workout or entering new progress measurements. Those values come from sample data or the basic client record.
  - Weight and key-lift values are shown in kilograms and the chart is not a general-purpose metric editor.
  - There is no client login/account; the client receives a tokenized check-in link or assigned-program link.
  - The client email field is stored and displayed, but there is no email delivery system.
  - Client rows are scoped in application queries. The database schema shown does not declare relational foreign keys, so referential integrity is largely application-managed.

### AI Program Builder — `/program-builder` and `/program-builder/:clientId`

- **What it does:** Lets the coach select a client, review/edit the training brief, enter goal, experience level, training days, equipment, injury/notes text, and optional instructions, then call the live platform model. The returned draft contains a title, summary, coach notes, days, and exercises. Every day focus, exercise name, sets, reps, and notes can be edited. Days and exercises can be added or removed. The coach can save a draft or save and assign it.
- **Status:** **Fully working as an AI-assisted draft workflow.** The AI call is not hardcoded; it uses the platform LLM with structured JSON output, validation, and a retry path.
- **Safety behavior:** The UI explicitly says: **“AI draft for coach review. Check injuries and contraindications before assigning.”** The server prompt tells the model to respect reported injuries and not give medical advice.
- **Limitations and risks:**
  - It is a draft generator, not a validated clinical or programming authority. There is no formal accuracy benchmark, safety evaluation set, or automatic contraindication checker.
  - AI latency and availability depend on the platform model route. If the model fails or returns unusable JSON, the coach receives an error rather than a guaranteed draft.
  - There is no version comparison, program history UI beyond saved rows, exercise library, templates, progression calculator, calendar, or client-side workout delivery.
  - The current limit is 12 program drafts per coach/IP per day in one container.

### Check-ins inbox — `/check-ins`

- **What it does:** Shows check-in submissions with a two-to-three-line AI summary, `All good` or `Needs a look` flag, reason for attention, source label, read/unread state, raw-answer expansion, Mark as read, and Regenerate summary. It has filters for All, Needs a look, and Unread. It also lets the coach select a client, copy a shareable form link, and preview it.
- **Status:** **Fully working for the current five-question workflow.** New public submissions are stored in the database and summarized by the live AI model before appearing in the inbox.
- **Limitations and risks:**
  - Seeded sample summaries are stored example records. They are not newly generated on every page load.
  - The model can flag attention, but the product does not prove that the flag is correct. The coach remains responsible for interpreting pain, injury, sleep, energy, and adherence information.
  - There is no coach reply, messaging, reminder, scheduling, notification, export, or client communication history.
  - AI summary/regeneration is limited to 40 calls per coach/IP per day in one container.

### Client-facing check-in form — `/check-in/:token`

- **What it does:** Provides a no-login, tokenized form with five questions: energy, completed sessions, sleep, pain/niggles/injuries, and what the client wants help with next week. It requires consent, displays “Your coach will see these answers,” applies text limits, includes a blank honeypot field, sends the submission through the live AI summarizer, and shows a confirmation state.
- **Status:** **Fully working for a supervised beta.**
- **Limitations and risks:**
  - Anyone who receives the link can submit; there is no client identity verification.
  - Links can be copied or forwarded. There is no expiry or rotate-link control in the UI.
  - It is not a medical intake or clinical screening tool. The form should not collect real health records during this beta.
  - Public form reads are limited to 60 per token/IP per hour and submissions to 5 per token/IP per hour, using in-memory state.

### Assigned read-only program page — `/program/:token`

- **What it does:** Shows the assigned program content through an unguessable share token. It includes copy/open actions from the coach side and a Print program action on the read-only page.
- **Status:** **Fully working** for assigned programs.
- **Limitations:** It is not a client account, delivery app, workout logger, messaging thread, or compliance tracker. The link is bearer-token access: possession of the link is the access control.

### Error handling, route fallback, and route manifest

- **What it does:** Provides a top-level Error Boundary with reload behavior, a Not Found page, protected-route redirects, a public route manifest at `/manus-routes.json`, and an unauthenticated `/api/health` endpoint.
- **Status:** **Fully working as infrastructure.**
- **Limitations:** There is no production monitoring dashboard, alerting, incident workflow, or user-visible diagnostic ID.

## 2. Completion estimate

These are delivery estimates, not claims of product-market fit.

| Target | Estimate | Meaning |
|---|---:|---|
| **Private beta with 3–5 coaches** | **78% complete** | The core workflow is built and testable. The remaining 22% is mostly production publication, environment verification, beta data/privacy cleanup, and supervised operational readiness. |
| **Open beta** | **55% complete** | The product can support a narrow group, but public access would expose the deployment, abuse-control, privacy, recovery, and support gaps listed below. |
| **Full public launch** | **42% complete** | A public paid product needs a stable production deployment, operating controls, account recovery, privacy/data handling, support, pricing/billing if charging, and evidence that coaches repeatedly use and pay for the workflow. |

The estimates are deliberately conservative. “The screen works” is not the same as “the product is ready to sell.”

## 3. What is still missing

### Must-have for the private beta

1. **Fix and verify production publication.** Configure the protected production session secret, redeploy, confirm the container stays running, and verify `/api/health`, login, demo login, invite sign-up, database reads/writes, AI generation, public check-in submission, and assigned program sharing from the real public URL.
2. **Confirm production database migrations and seed behavior.** Verify `0000_coachos_initial.sql`, `0001_hardening_fields.sql`, and `0002_beta_invites.sql` are applied to the database used by the published container. Confirm that the demo account and each new coach receive their own sample roster.
3. **Resolve the anonymized-data contradiction.** Either make client email optional and stop displaying it by default, or change the onboarding rule. For this beta, the safer choice is to make email optional and instruct testers to use initials only.
4. **Create and track the first five invite codes.** Use one code per coach, label each one, keep a simple tester-to-code mapping, and revoke unused codes after the cohort is complete.
5. **Use the beta onboarding protocol.** Testers must use anonymized data only: first names or initials, no phone numbers, email addresses, ID numbers, or real medical details. The beta is supervised validation, not production handling of sensitive client records.
6. **Keep a manual incident and feedback loop.** Record login failures, AI failures, confusing screens, time-to-first-value, whether a coach submits a real check-in through the form, and whether the coach would keep using the product next week.
7. **Make a basic backup/restore decision.** Before real testers use the system, know how the managed database is backed up and how a damaged sample roster or test account will be restored. There is currently no documented application-level restore workflow.

### Must-have for an open/public launch

1. **Stable production hosting, domain, HTTPS, and deployment checks.** The current project is configured for a container with `Dockerfile` and health path `/api/health`, but production publication is failed and no confirmed live domain exists.
2. **Account recovery and lifecycle basics.** Add password reset, account deletion, email-change handling, and a clear way to revoke or rotate active sessions.
3. **Privacy and data operations.** Add a privacy notice, retention/deletion policy, export or support-assisted deletion process, and clear handling rules for client data sent to the AI model. Do not publicly launch a fitness-data product without making these rules explicit.
4. **Abuse protection that survives restarts and scaling.** Move the in-memory limiter to a shared store or platform-level control. Verify how `x-forwarded-for` is populated by the production proxy before relying on IP-based limits.
5. **AI quality and safety evidence.** Create a small evaluation set of anonymized check-ins and training briefs. Track false attention flags, missed attention flags, unusable drafts, latency, retries, and coach overrides. Define what the product does when the model is unavailable.
6. **Operational visibility.** Add error logging, deployment rollback instructions, uptime/health checks, AI failure visibility, database failure handling, and an owner process for responding to a beta report.
7. **A commercial path.** If charging coaches, add billing/payment handling only after the workflow is validated. A public paid launch also needs pricing, terms, invoices/receipts, cancellation, and support expectations.
8. **Real onboarding and data portability.** Decide whether clients remain records with share links or eventually receive accounts. Add import/export only when interviews show it is necessary, but do not claim easy switching without it.
9. **Responsive and accessibility QA on real devices.** The layout is designed responsively, but a public launch still needs a short phone/laptop pass covering form errors, keyboard use, long client names, small screens, slow AI responses, and link sharing.

### Nice-to-have; can wait

Do **not** build these before the five-coach pilot produces repeated evidence that they are the main blocker:

- Payments and billing, if the pilot is still manual and unpaid.
- Nutrition tracking.
- In-app messaging/chat.
- Scheduling and reminders.
- Native mobile apps.
- Video or exercise media libraries.
- Wearables and third-party integrations.
- Team accounts, multi-coach permissions, and admin panels.
- Branded client apps.
- Advanced analytics, automations, or a large exercise database.

## 4. Technical state

### Stack

- **Frontend:** React 19, TypeScript, Tailwind CSS v4, Wouter, Recharts, TanStack Query/tRPC client.
- **Backend:** Node.js, Express, tRPC, esbuild bundle.
- **Database:** Manus-managed MySQL through Drizzle ORM.
- **AI:** Manus platform LLM through the OpenAI-compatible chat-completions route. The program builder and public/form check-in summarizer use live calls with structured output validation and retry behavior.
- **Authentication:** Custom email/password accounts. Passwords use scrypt with per-password salts and constant-time comparison. Sessions are HMAC-signed tokens in an HTTP-only cookie.
- **Security controls:** Invite-gated sign-up, input caps, honeypot, explicit consent on the public form, coach-scoped queries, tokenized public links, AI prompt delimiting for untrusted check-in text, and rate limits.

### Hosting and publishing

- The project directory is `/home/ubuntu/coachosai`.
- The configured runtime port is **3000** and the development Preview is currently healthy: `/api/health` returns HTTP 200.
- The project is configured for a **container deployment** using `Dockerfile`, with health path `/api/health`.
- The canonical repository provider is Manus. Updates are saved by committing to `main` and pushing to the canonical remote; publication is a separate step and automatic publication is currently disabled.
- The current deployment state is **failed**. The infrastructure probe reports `app_not_published`, so do not call the Preview URL a production/live URL.

### Does data save?

**Yes, when the database and environment are available.** The data is not only demo state held in React memory.

The database contains coaches, beta invites, clients, check-ins, programs, coach notes, and workout sessions. New coaches receive their own copied sample roster. New clients, notes, saved drafts, assigned programs, and public-form submissions are written to the database. The system does not automatically reseed a coach once that coach already has clients.

The nine initial clients, their workout histories, progress points, and seeded check-ins are sample data. They are labelled in the interface and should not be presented as real users, testimonials, or outcomes.

### Main technical risks

1. **Current production outage:** the server calls the required session-secret check before it starts. If the deployed environment does not provide a 32+ character secret, the process exits and there is no live app.
2. **Single-container rate limiting:** all abuse and AI-cost limits are process-local. A restart clears them; multiple instances would not share them.
3. **Unknown AI cost and quality:** the current platform environment does not expose usable pricing metadata. The code bounds call volume, but it cannot honestly state a dollar cost yet. AI output has not been benchmarked against a labelled evaluation set.
4. **Bearer-token links:** public check-in and assigned-program pages rely on possession of an unguessable link. There is no identity verification, expiry, or rotation UI.
5. **No account recovery:** a coach who loses the password cannot recover the account through the product.
6. **Privacy/process gap:** the app handles free-text injury and check-in fields, but the beta process must keep them anonymized and must not be treated as a clinical record system.
7. **Application-managed relationships:** the schema does not show explicit foreign-key declarations for the coach/client/check-in/program relationships. The server performs ownership checks, but database-level referential integrity is not a complete backstop.
8. **Proxy-dependent IP identity:** the limiter reads the first `x-forwarded-for` value. This must be verified against the production proxy behavior before treating IP throttling as a strong control.
9. **Limited operational recovery:** there is no documented backup restore runbook, public status page, alerting, or rollback drill.
10. **Commercial risk:** zero paying customers means the product may still be solving a low-priority problem, even though the core workflow is technically functional.

## 5. Realistic timeline at 2–3 hours per day

### Private beta: 2–4 working days after the secret is available

- Configure the protected production secret and redeploy: **0.5–1 day**.
- Run the live end-to-end smoke test and fix deployment/runtime issues: **0.5–1.5 days**.
- Fix the client-email/anonymization mismatch and confirm invite codes: **0.5–1 day**.
- Prepare the five-coach cohort and feedback log: **0.5 day**.

This is a technical estimate. The first real beta cohort should run for at least **14 days** so that coaches have time to use the program and check-in workflows repeatedly.

### Open beta: approximately 2–4 weeks after the private beta starts

This depends on what the first five coaches report. The likely work is not a large feature build. It is fixing blocking reliability/friction issues, improving onboarding, confirming that the AI output is trusted, and deciding whether the product is used weekly without founder prompting.

Do not open access simply because the calendar says two weeks have passed. Open beta should require repeated activation and at least some coaches who say they would be disappointed if the product disappeared.

### Full public launch: approximately 6–10 weeks after validated pilot evidence

This assumes the pilot shows repeated value and the product remains narrow. The time covers account recovery, privacy/data operations, durable abuse controls, monitoring, AI evaluation, domain/hosting confidence, commercial terms, and whichever single workflow improvement the pilot proves necessary.

If the pilot does not produce repeated use or willingness to pay, the correct next step is a product decision, not more feature development.

## 6. Next five actions, in order

### 1. Unblock and verify production

**Prompt:**

> Fix the CoachOS AI production deployment using the protected production session-secret workflow. Do not put any secret in code, files, shell output, or chat. After the secret is configured, redeploy from the current `main` checkpoint and verify the real public URL end to end: `/api/health`, demo login, invite sign-up, normal login, database reads/writes, AI program generation, public check-in submission, and assigned program sharing. Report the exact deployment result and any remaining blocker.

### 2. Remove the beta privacy contradiction

**Prompt:**

> Make the smallest safe change needed so beta testers can use anonymized client records without entering client email addresses. Keep the current product scope and data model as intact as possible. Make client email optional or replace the requirement with a clearly non-PII placeholder, update the Dashboard/Profile validation and onboarding copy, run `pnpm check`, `pnpm test`, and `pnpm build`, and explain exactly what changed.

### 3. Finish the private-beta operating setup

**Prompt:**

> Prepare CoachOS AI for the first five-coach supervised pilot without adding product features. Verify the production migrations, create ten single-use invite codes labelled Tester 01 through Tester 10, document the CLI commands to list/create/revoke them, and update the beta onboarding and feedback log so testers use anonymized data and report blocking, major, minor, or suggestion feedback.

### 4. Run the 14-day value test before building more

**Prompt:**

> Help me run a 14-day CoachOS AI pilot with five independent online or hybrid coaches. Give me a simple daily/weekly tracking sheet for activation time, programs generated, check-ins submitted, summaries reviewed, manual work saved, blockers, repeat usage, and willingness to pay at R500–R900/month. Do not recommend new features unless the same problem appears repeatedly across coaches.

### 5. Build only the most repeated retention blocker

**Prompt:**

> Review the completed five-coach pilot feedback and identify the single repeated problem that prevents weekly use. Compare it against the existing scope and the no-scope-creep rule. Propose the smallest implementation that improves the weekly exception-management workflow, and do not add payments, nutrition, chat, integrations, native apps, teams, or other features unless the evidence directly requires one of them.

## Final readiness verdict

- **For a supervised 3–5 coach private beta:** almost ready, but **not until the deployment secret and live smoke test are complete**.
- **For an open beta:** not yet.
- **For a paid public launch:** not yet.
- **For market fit:** unknown. The product has a plausible narrow workflow, but there is currently no commercial evidence.

The right move is to stop expanding the product, make the published app reliable, onboard five coaches personally, and measure repeated weekly use and willingness to pay. If those signals are weak, change the proposition or stop. Do not use more features to avoid that test.

## Project evidence reviewed

- `plan.md`
- `TODO.md`
- `README.md`
- `BETA_ONBOARDING.md`
- `TESTER_FEEDBACK_LOG.md`
- `COACHOS_VIABILITY_REPORT.md`
- `client/src/App.tsx`
- `client/src/components/AppShell.tsx`
- `client/src/pages/Login.tsx`
- `client/src/pages/Dashboard.tsx`
- `client/src/pages/ClientProfile.tsx`
- `client/src/pages/ProgramBuilder.tsx`
- `client/src/pages/CheckIns.tsx`
- `client/src/pages/ClientCheckIn.tsx`
- `server/routers.ts`
- `server/db.ts`
- `server/ai.ts`
- `server/_core/auth.ts`
- `server/_core/cookies.ts`
- `server/_core/index.ts`
- `server/limits.ts`
- `drizzle/schema.ts`
- `client/public/manus-routes.json`

## Verification evidence

- `pnpm check` — passed.
- `pnpm test` — passed: **6 tests**.
- `pnpm build` — passed; Vite and server bundle completed. Vite emits a non-blocking warning about the platform config script lacking a `type="module"` attribute, and a bundle-size warning over 500 kB.
- Preview `GET /api/health` — HTTP **200**.
- Production infrastructure probe — **failed / app not published**.
