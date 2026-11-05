# Deploying CoachOS AI (private beta)

Plain-English guide for putting CoachOS AI online for 3–5 coaches. Nothing here has been done
for you: every account, card and click below is yours to make. Prices are rough (checked
October 2026) and change, so confirm them on each provider's pricing page.

---

## 1. Choosing where to host

You need two things: **somewhere to run the app** (it ships as a Docker container) and a
**managed MySQL database with automatic daily backups**.

| Option | App | Database | Rough monthly cost | Backups | Beginner-friendliness |
| --- | --- | --- | --- | --- | --- |
| **A. DigitalOcean** (recommended) | App Platform, from your GitHub repo using the Dockerfile | Managed MySQL (1 GB) | about **$20–27** (app ~$5–12 + database ~$15) | Automatic daily backups and point-in-time restore, shown on the database's **Backups** tab | One dashboard, one bill, clear menus |
| B. Railway | Service from your GitHub repo (Dockerfile) | MySQL template on a volume | about **$5–15** ($5 Hobby plan includes $5 usage) | Check whether volume backups are available on your plan; otherwise you must schedule your own dumps | Very quick to start, but backups are your job |
| C. Render + separate database | Render web service (~$7) | A managed MySQL elsewhere (e.g. DigitalOcean ~$15) | about **$22+** | From the database provider | Two companies to set up and connect |

**Recommendation: Option A, DigitalOcean.** It's slightly dearer than Railway, but the database
backups are automatic and restorable from a button, which matters more than $10 a month when real
coaches' data is involved. Everything below assumes Option A.

**Before you start you need:**
1. The code on **GitHub** in a private repository (App Platform deploys from GitHub). We skipped
   this step earlier; do it first.
2. A **DigitalOcean account** with a payment method (your decision; it costs money).
3. Your **Gemini API key** (see the paid-tier steps from Phase 4 before real coaches use AI).

---

## 2. Production settings (environment variables)

Set these in App Platform → your app → **Settings → App-Level Environment Variables**. Tick
**Encrypt** for anything secret. Names only here; never paste values into chat or commit them.

**Required**

| Name | Notes |
| --- | --- |
| `DATABASE_URL` | `${coachos-db.DATABASE_URL}` once the database is attached to the app (step 3.4). |
| `DATABASE_CA_CERT` | `${coachos-db.CA_CERT}` (step 3.4). The database's CA certificate, so the app can verify its encrypted connection. Without it, DigitalOcean connections fail. |
| `APP_SESSION_SECRET` | 64+ random characters, **encrypted**. Make one on your laptop: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`. Never reuse your laptop's value. |
| `GEMINI_API_KEY` | Encrypted. Without it the app runs but AI features are off. |
| `TRUST_PROXY` | Start with `1`, then confirm with Admin → Coaches → **Connection check** (step 5). |
| `TZ` | Your time zone, e.g. `Africa/Johannesburg` or `Europe/London`, so "today" matches your coaches' day. The app stores and reads times in UTC whatever this is, so it's safe that the database runs in UTC. |

**Set by the Dockerfile (leave alone):** `NODE_ENV=production`, `PORT=3000`.

**Optional**

| Name | Notes |
| --- | --- |
| `COACHOS_MODEL` | Gemini model; default `gemini-3-flash-preview`. |
| `AI_PRICE_INPUT_PER_MILLION`, `AI_PRICE_OUTPUT_PER_MILLION` | For the AI usage cost estimate. |
| `PHOTOS_ENABLED` | Keep `false` until privacy, terms, deletion and photo storage are ready. |
| `PHOTO_STORAGE`, `S3_ENDPOINT`, `S3_BUCKET`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | Only when photos are switched on (private Cloudflare R2 / Backblaze B2 bucket). |

**Not needed in production:** anything starting with `MANUS_`; `COACHOS_DEMO_ENABLED` and
`COACHOS_DEMO_PASSWORD` (old demo account, leave unset); `PHOTO_LOCAL_DIR` (laptop-only photo
folder, used only with `PHOTO_STORAGE=local`, which production refuses).

---

## 3. Step by step on DigitalOcean

### 3.1 Create the database
1. DigitalOcean → **Databases → Create Database Cluster**.
2. Engine **MySQL 8**, the smallest plan (1 GB RAM), a region close to your coaches.
3. Name it `coachos-db` → **Create**. Wait until it says *Online* (a few minutes).
4. On the **Overview** tab note the region. On **Backups**, confirm daily backups are listed
   and how many days are kept.

### 3.2 Create a database and user for the app
1. **Users & Databases** tab → **Add database** named `coachos`.
2. **Add user** named `coachos_app` (keep the default password method). Copy the password
   straight into your password manager.

### 3.3 Create the app
1. **Apps → Create App → GitHub**, authorise DigitalOcean for your **private** `coachosai` repo,
   branch `main`.
2. It detects the **Dockerfile**. Set **HTTP port 3000**.
3. Choose the smallest instance with at least **1 GB RAM** (image processing needs headroom).
4. **Health check**: HTTP path `/api/health`.
5. Add the environment variables from section 2 (you'll fill `DATABASE_URL` next).

### 3.4 Connect the app to the database
1. In the app: **Add Resources → Database → Previously created DigitalOcean database** →
   cluster `coachos-db`, database `coachos`, user `coachos_app`. Name the component
   `coachos-db`. This also adds the app to the database's **Trusted sources**.
2. Set these two app variables exactly as written (DigitalOcean fills in the real values, so
   no password is ever copied by hand):
   - `DATABASE_URL` = `${coachos-db.DATABASE_URL}`
   - `DATABASE_CA_CERT` = `${coachos-db.CA_CERT}`
3. Database → **Settings → Trusted sources**: check the app is listed and nothing else.

*Shortcut:* the repo has a ready-made spec in [.do/app.yaml](.do/app.yaml) with all of the
above. With the `doctl` command-line tool you can run `doctl apps create --spec .do/app.yaml`
(change `region` and `TZ` first), then add the two secrets from section 2 in the dashboard.

### 3.5 Deploy
1. Click **Create Resources / Deploy**. The first build takes 5–10 minutes.
2. On start the container **applies database migrations automatically**
   (`[Migrate] Database is up to date` in **Runtime Logs**), then starts the server.
3. When the deploy is *Active*, open the app's URL + `/api/health`. It should show
   `{"status":"ok","database":"ok"}`.

### 3.6 Create your founder account
The app is invite-only, so make the first invite from inside the app container:
1. App → **Console** tab (a terminal inside the running app).
2. Run `node dist/scripts/manage-beta-invites.js create --label "Founder"` and copy the code.
3. Sign up at `/login` → **Sign up** with that code, your email and a **new** password.
4. Back in the Console: `node dist/scripts/set-admin.js --email you@example.com`.
5. Log out and in again. **Admin** links now appear in the sidebar.

### 3.7 Custom domain (optional)
App → **Settings → Domains → Add domain**, then follow the DNS instructions. HTTPS is automatic.

---

## 4. Backups and restore

### What is backed up
- **Database (all coach and client data):** DigitalOcean's automatic **daily backups** (kept for
  the number of days shown on the Backups tab) plus **point-in-time restore**.
- **Your own extra copy (recommended weekly):** a dump file on your laptop (below).
- **Not backed up:** the app itself (it's rebuilt from GitHub) and progress photos if you ever
  switch them on (decide on bucket backups before enabling photos).

### Weekly extra copy to your laptop
1. Database → **Trusted sources**: temporarily add your laptop's IP.
2. On your laptop (MariaDB tools are already installed), in PowerShell:
   ```
   & "C:\Program Files\MariaDB 13.0\bin\mariadb-dump.exe" --ssl --single-transaction --routines -h HOST -P 25060 -u coachos_app -p coachos > coachos-backup-YYYY-MM-DD.sql
   ```
   Type the password when asked (it isn't shown).
3. Remove your laptop IP from Trusted sources again.
4. Keep the file somewhere private and encrypted (it contains client data). Delete copies older
   than your retention period.

### Restore after a real problem
1. Database → **Backups** → pick the backup (or a point in time) → **Restore**. DigitalOcean
   restores into a **new** cluster.
2. In the new cluster create the same `coachos_app` user, then update the app's `DATABASE_URL`
   to the new host and redeploy.
3. Check `/api/health`, log in, and spot-check a few clients.
4. When you're sure, delete the old cluster.

### Test restore (do this once before the beta, then every few months)
1. Database → **Backups** → **Restore** the latest backup into a new cluster named
   `coachos-restore-test`. (It's billed by the hour; a test of an hour or two costs cents.)
2. Add your laptop to its Trusted sources and run, on your laptop:
   ```
   & "C:\Program Files\MariaDB 13.0\bin\mariadb.exe" --ssl -h RESTORE_HOST -P 25060 -u doadmin -p -e "SELECT COUNT(*) FROM coachos.coaches; SELECT COUNT(*) FROM coachos.clients; SELECT COUNT(*) FROM coachos.checkIns;"
   ```
3. Compare the counts with the live app (they should match as of the backup time).
4. **Destroy** `coachos-restore-test` so it stops costing money. Write down the date you tested.

You can also practise for free with your weekly dump file on your laptop:
create an empty local database and load it with
`Get-Content coachos-backup-YYYY-MM-DD.sql | & "C:\Program Files\MariaDB 13.0\bin\mariadb.exe" -u root -p coachos_restore_test`.

---

## 5. After deploying
Work through **FIRST_RUN_CHECKLIST.md**, including the TRUST_PROXY connection check.

## 6. Updating the app later
Push to `main` on GitHub. App Platform rebuilds and deploys automatically, and new database
migrations are applied on start (Runtime Logs show `[Migrate] Applying N migration(s): …`).

**Before any update that adds a file in `drizzle/`** (a migration):
1. Database → **Backups** → note the time, or use **Fork** / a manual dump (section 4) so you
   have a copy from just before the deploy. Point-in-time restore also works for this.
2. Then push.

### If a migration fails
The container logs `[Migrate] Failed: …` and the new version **does not start**; App Platform
keeps the previous version running. MySQL can't roll table changes back, so a migration that
failed halfway may have applied some of its steps, and simply redeploying will usually fail again
on the same step.
1. Don't keep redeploying. Copy the `[Migrate]` lines from **Runtime Logs**.
2. Easiest and safest: restore the backup from step 1 above (section 4, "Restore after a real
   problem"), fix the migration in the code, and deploy again.
3. Or, if you're comfortable with SQL: compare the failed migration file in `drizzle/` with the
   database, finish or undo its remaining statements by hand, then redeploy.
