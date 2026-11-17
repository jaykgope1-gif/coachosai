# First-run checklist (after deploying)

Do this once after the first deploy, and again after big updates. Use **made-up data only**
(first names like "Test A."), then delete it. Tick each box.

## 1. The app is healthy
- [ ] Open `https://YOUR-APP/api/health` → shows `{"status":"ok","database":"ok"}`.
- [ ] Runtime logs show `[Migrate] Database is up to date` and `Server listening on port 3000`,
      and **no** `[Startup] GEMINI_API_KEY is not set` warning.
- [ ] Set up a free uptime monitor (UptimeRobot or Better Stack) on `/api/health`, every 5 minutes,
      alerting your email.

## 2. Login and security
- [ ] Logged out, `https://YOUR-APP/` shows the landing page; **Join the beta** with a made-up
      email → "you're on the list" → it appears in Admin → **Beta sign-ups** (then remove it there).
- [ ] You can log in at `/login`; the address bar shows a padlock (HTTPS). Visiting `/` while
      logged in goes straight to **This week**.
- [ ] Admin → **Coaches** → **Connection check**: the address shown matches your public IP
      (search "what is my IP"). If it shows a private address (10.x, 172.16–31.x, 100.64.x),
      raise `TRUST_PROXY` by 1, redeploy, check again.
- [ ] Log in on your phone too, then Account settings → **Log out of all devices** on the laptop.
      Refresh the phone: it's logged out.

## 3. Invite sign-up
- [ ] Admin → **Beta invites** → create one for "Test coach".
- [ ] In a private window, sign up with it (made-up email like `test-coach@example.com`).
- [ ] Try the same invite again → refused as already used.
- [ ] Try signing up again with your own email and a fresh invite → "already exists", and the
      invite stays unused.

## 4. Program draft (AI)
- [ ] Add a client "Test A." → open them → **Build a program** → **Generate**. A draft appears
      within ~10 seconds and is clearly a draft for review.
- [ ] Admin → **AI usage** shows the request for today.

## 5. Check-in submit
- [ ] Copy Test A.'s **check-in link** → open in a private window → submit made-up answers →
      "Thanks" screen.
- [ ] Within about a minute it appears in **Check-ins** with a summary and flag.

## 6. Share links
- [ ] Copy the **training log link** → open privately → log a bodyweight and a lift → they show
      on Test A.'s profile.
- [ ] Assign the program → **Copy client link** → opens read-only in a private window.
- [ ] **Revoke old link** on the profile → the old check-in and log links show "isn't active";
      **Revoke link** on the program → the program link stops working.

## 7. This week and the new coach tools
- [ ] **This week** lists Test A. with the reason (e.g. after a check-in that reports pain), a next
      step and a suggested message. Mark **Done** with a note → moves to "Handled"; **Undo** works;
      the note appears on Test A.'s profile (Overview → Your weekly actions).
- [ ] Open the suggested message: with `GEMINI_API_KEY` set, an "AI draft" replaces the text after a
      few seconds, greeting the client by first name (not initials).
- [ ] **Clients**: search for "Test", sort by each option; Test A.'s status shows a reason in words.
- [ ] On Test A.: switch the four tabs (Overview, Training, Check-ins, Notes). On **Training**, add a
      weigh-in, a lift and a session for a program day → "Program vs logged" counts it, and the
      client's log page shows the entries as "added by your coach" without edit buttons.
- [ ] **Program Builder**: save Test A.'s program as a template, start a new draft from it for
      another test client (no AI wait), rename it, delete it.
- [ ] **Check-ins → Edit your questions**: add a yes/no question, remove the sleep question, save.
      Open the check-in link: the new question shows; submit; the answer appears in the inbox.
      This week says "Not enough data" for sleep. Then **Reset to default**.
- [ ] **Clients → Import CSV**: download the template, import it → 2 sample rows added; a row with a
      bad sessions number is highlighted and skipped. Delete the imported test clients.
- [ ] **Export all data** (Clients or Account settings) downloads a zip; open `clients.csv`.
- [ ] Give Test A. a phone number (Edit client → contact details, with country code). When their
      check-in is overdue, **Remind on WhatsApp** opens WhatsApp with the message ready (don't send).
- [ ] **Account settings → Your logo**: upload a PNG; the check-in, log and program pages show it.
- [ ] If you set `RESEND_API_KEY`, `EMAIL_FROM` and `APP_URL`: `/login` shows **Forgot password?**;
      request a reset for the test coach's email → the email arrives within a minute, the link sets
      a new password, and the same link then says it was already used.

## 8. On a phone
- [ ] Open This week, Clients, a client profile and a check-in link on your phone: nothing scrolls
      sideways, buttons are easy to tap, and the bottom tabs switch pages.

## 9. Delete flows
- [ ] On Test A. → **Delete client** → type the name → gone from the dashboard, and its old links
      don't work.
- [ ] Log in as the test coach (private window) → Account settings → **Delete my account**
      (password + DELETE) → logged out; logging in again fails.
- [ ] Admin → Coaches no longer lists the test coach. Delete the test invite if unused.

## 10. Pages and backups
- [ ] `/terms`, `/privacy`, `/support` load and show your support email; the [bracketed] items
      have been reviewed and filled in.
- [ ] Database → Backups shows at least one automatic backup (check the next day).
- [ ] Do the **test restore** in DEPLOY.md section 4 before inviting real coaches.

When every box is ticked, invite your first real coach.
