/** Events in the security log (Admin → Activity log), with plain-English labels. */
export const ACTIVITY_EVENTS = {
  login: "Logged in",
  login_failed: "Wrong password",
  login_locked: "Account locked (too many wrong passwords)",
  signup: "Signed up",
  logout: "Logged out",
  logout_everywhere: "Logged out of all devices",
  password_changed: "Changed password",
  account_deleted: "Deleted their account",
  client_deleted: "Deleted a client",
  admin_invite_created: "Founder: created an invite",
  admin_invite_revoked: "Founder: revoked an invite",
  admin_request_invited: "Founder: invited a beta request",
  admin_password_reset: "Founder: reset a coach's password",
  admin_coach_deleted: "Founder: deleted a coach account",
} as const;

export type ActivityEvent = keyof typeof ACTIVITY_EVENTS;

export const ACTIVITY_FILTERS = {
  all: { label: "All", events: null },
  logins: { label: "Logins", events: ["login", "logout", "logout_everywhere", "signup"] },
  failed: { label: "Failed logins", events: ["login_failed", "login_locked"] },
  changes: { label: "Changes", events: ["password_changed", "account_deleted", "client_deleted"] },
  founder: { label: "Founder actions", events: ["admin_invite_created", "admin_invite_revoked", "admin_request_invited", "admin_password_reset", "admin_coach_deleted"] },
} as const satisfies Record<string, { label: string; events: readonly ActivityEvent[] | null }>;

export type ActivityFilter = keyof typeof ACTIVITY_FILTERS;

export const ACTIVITY_KEEP_DAYS = 90;

/** "Chrome on Android" from a browser's User-Agent; never stores the full string. */
export function describeDevice(userAgent: string | undefined | null): string {
  const ua = userAgent ?? "";
  if (!ua) return "Unknown device";
  const os = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows" : /Mac OS X|Macintosh/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : "";
  const browser = /SamsungBrowser/.test(ua) ? "Samsung Internet" : /Edg\//.test(ua) ? "Edge" : /OPR\/|Opera/.test(ua) ? "Opera" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : /curl|python|node|axios|Go-http|okhttp|bot|spider/i.test(ua) ? "Script or bot" : "Browser";
  return os ? `${browser} on ${os}` : browser;
}
