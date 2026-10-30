# CoachOS AI Phase A Operations

## Founder admin access

The single admin account is `jobkgope1@gmail.com`. After deployment, sign in normally at `https://coachosai-o2vbt4rx.manus.space/login`, then open:

- `https://coachosai-o2vbt4rx.manus.space/admin/invites`
- `https://coachosai-o2vbt4rx.manus.space/admin/feedback`

The server checks the signed session and `isAdmin` on every admin page and API call. Non-admin requests receive HTTP 403 and are logged as security events. The CLI command that assigns the role is:

```bash
pnpm admin:set --email founder@example.com
```

It clears the admin flag from other coach accounts before assigning the single role. To remove access:

```bash
pnpm admin:set --email founder@example.com --remove
```

## Invite management

The admin page can create, list, copy, and revoke single-use invite codes. The CLI equivalents are:

```bash
pnpm beta:invites list
pnpm beta:invites create --label "Coach name" --uses 1
pnpm beta:invites revoke COACHOS-...
pnpm beta:invites seed --count 10 --label-prefix "BETA-" --uses 1
```

Each signup consumes exactly one valid, active, unexpired invite. New coaches start with an empty dashboard. No demo account button or automatic sample roster is exposed in production.

## Beta data rules

Use first names, initials, or invented labels only. Do not enter real client names, email addresses, phone numbers, ID numbers, medical details, diagnoses, or health records. The client-facing form should use synthetic answers during beta testing.

Production application sessions fail closed unless the protected `APP_SESSION_SECRET` is at least 64 characters. `MANUS_JWT_SECRET` is platform-managed and is not read by CoachOS AI's self-managed cookie session.

The retained demo account and sample roster are marked as non-public and are not recreated at startup. The Phase A data export is stored outside the repository at:

`/home/ubuntu/coachosai-production-backups-2026-10-10/phase-a-full-data-20261010T072843Z.json`

## Share links

On a client profile, “Revoke old link” rotates the check-in token so the previous URL stops working immediately. “Revoke link” on an assigned program removes its public share token and returns it to draft status.
