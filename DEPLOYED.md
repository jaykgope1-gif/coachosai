# Live deployment record

Set up on 19 November 2026 (DigitalOcean, following DEPLOY.md).

| What | Value |
| --- | --- |
| Live URL | https://coachos-etazs.ondigitalocean.app |
| Health check | https://coachos-etazs.ondigitalocean.app/api/health → `{"status":"ok","database":"ok"}` |
| App | App Platform app `coachos` (id `b267e558-76e0-481d-bca4-67595a9eb012`), region London, 1 container, 1 GB RAM, ~$12/month, deploys on every push to `main` |
| Database | Managed MySQL 8.4 `coachos-db` (id `813f7a86-e95c-4c64-925e-6e54c5c32bbc`), London, 1 GB, ~$15/month; database `coachos`, user `coachos_app` |
| Backups | Automatic daily (11:25 UTC), kept 7 days, point-in-time restore within those 7 days (DigitalOcean docs). **Destroying the `coachos-db` cluster also destroys its backups.** |
| Test restore | 19 Nov 2026: point-in-time restore into a temporary cluster; coaches, invites, clients and migrations matched the live database exactly; temporary cluster deleted. Repeat every few months. |
| Database access | Trusted sources: only the `coachos` app |
| Uptime check | DigitalOcean uptime check `coachos-health` on `/api/health` (id `3ba50971-77dd-4a4f-9227-d25fd7650c0e`) |
| Uptime alerts | Down for 2 minutes, and SSL certificate expiring within 30 days, emailed to the DigitalOcean account email |
| App alerts | Deploy failed, domain failed, more than 3 restarts in 5 minutes (sent to the DigitalOcean account email) |
| Settings | `DATABASE_URL` and `DATABASE_CA_CERT` bound to `coachos-db`; `APP_SESSION_SECRET` encrypted, generated at setup (never displayed); `TRUST_PROXY=2` (with 1 the app saw Cloudflare's address `104.22.x.x` for every visitor; with 2 it sees the real visitor and ignores a forged `X-Forwarded-For`, checked 19 Nov); `TZ=Africa/Johannesburg`; `PHOTOS_ENABLED=false` |

## Still to do by the founder

- [x] `GEMINI_API_KEY` added (encrypted); live AI program draft checked on 19 Nov (4.4 s).
- [x] Founder account created and made admin.
- [x] TRUST_PROXY checked on the live app (set to 2).
- [x] Uptime alerts added.
- [x] Terms/Privacy details filled in: operator Boipelo Kgope (South Africa), free Gemini tier stated, reply within 2 working days, backups kept 7 days.
- [ ] Lawyer review of the remaining brackets: legal basis for health information and users' rights (POPIA), notice terms, liability.
- [x] Test restore done (19 Nov).
