# Live deployment record

Set up on 19 November 2026 (DigitalOcean, following DEPLOY.md).

| What | Value |
| --- | --- |
| Live URL | https://coachos-etazs.ondigitalocean.app |
| Health check | https://coachos-etazs.ondigitalocean.app/api/health → `{"status":"ok","database":"ok"}` |
| App | App Platform app `coachos` (id `b267e558-76e0-481d-bca4-67595a9eb012`), region London, 1 container, 1 GB RAM, ~$12/month, deploys on every push to `main` |
| Database | Managed MySQL 8.4 `coachos-db` (id `813f7a86-e95c-4c64-925e-6e54c5c32bbc`), London, 1 GB, ~$15/month; database `coachos`, user `coachos_app` |
| Backups | Automatic daily (scheduled 11:25 UTC); first backup taken at creation |
| Database access | Trusted sources: only the `coachos` app |
| Uptime check | DigitalOcean uptime check `coachos-health` on `/api/health` (id `3ba50971-77dd-4a4f-9227-d25fd7650c0e`) |
| App alerts | Deploy failed, domain failed, more than 3 restarts in 5 minutes (sent to the DigitalOcean account email) |
| Settings | `DATABASE_URL` and `DATABASE_CA_CERT` bound to `coachos-db`; `APP_SESSION_SECRET` encrypted, generated at setup (never displayed); `TRUST_PROXY=1`; `TZ=Africa/Johannesburg`; `PHOTOS_ENABLED=false` |

## Still to do by the founder

- [ ] Add `GEMINI_API_KEY` (encrypted) in App → Settings → web → Environment variables; AI is off until then.
- [ ] Founder account: App → Console → `node dist/scripts/manage-beta-invites.js create --label "Founder"`, sign up with the code, then `node dist/scripts/set-admin.js --email <your email>`.
- [ ] Admin → Coaches → Connection check (TRUST_PROXY).
- [ ] Add an email alert to the uptime check (Monitoring → Uptime → coachos-health → Create alert).
- [ ] Terms/Privacy review and the [bracketed] items; Gemini paid tier decision.
- [ ] One test restore (DEPLOY.md section 4) before inviting real coaches.
