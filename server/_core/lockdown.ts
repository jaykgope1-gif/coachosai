/**
 * The kill switch, for when CoachOS is under attack. Set COACHOS_LOCKDOWN in
 * DigitalOcean (App settings -> environment variables) and the app redeploys:
 *
 *   signups  new sign-ups, the "Request beta access" form and the demo are refused
 *   all      everything is refused except logging in and the founder's admin
 *            pages, so you can still see what's happening
 *
 * Remove the setting (or leave it empty) to switch back on. Unset by default.
 */
export type LockdownMode = "off" | "signups" | "all";

export function lockdownMode(): LockdownMode {
  const value = (process.env.COACHOS_LOCKDOWN ?? "").trim().toLowerCase();
  return value === "signups" || value === "all" ? value : "off";
}

export const SIGNUPS_PAUSED_MSG = "New sign-ups are paused for a little while. Please try again later.";
export const APP_PAUSED_MSG = "CoachOS is paused for a short while. Your data is safe; please try again soon.";

const SIGNUP_PATHS = new Set(["auth.signup", "access.request", "auth.demoLogin"]);
/** Still answered in "all": checking who you are, logging in and out (so the founder can get in). */
const ALWAYS_OPEN = new Set(["auth.me", "auth.login", "auth.logout"]);

/** Why a call is refused right now, or null when it may go ahead. */
export function lockdownRefusal(path: string, isAdmin: boolean, mode: LockdownMode = lockdownMode()): string | null {
  if (mode === "off") return null;
  if (SIGNUP_PATHS.has(path)) return mode === "all" ? APP_PAUSED_MSG : SIGNUPS_PAUSED_MSG;
  if (mode === "signups" || ALWAYS_OPEN.has(path) || isAdmin) return null;
  return APP_PAUSED_MSG;
}
