/**
 * "Request beta access" on the public landing page: the answers a coach can
 * pick, shared by the form, the server's validation and the admin list.
 */
export const COACHING_TYPES = ["Personal trainer (in person)", "Online coach", "Strength & conditioning", "Gym or studio owner", "Other"] as const;
export const CLIENT_COUNTS = ["1–10", "11–25", "26–50", "More than 50"] as const;
export const ACCESS_REQUEST_STATUSES = ["new", "invited", "dismissed"] as const;

export type CoachingType = (typeof COACHING_TYPES)[number];
export type ClientCount = (typeof CLIENT_COUNTS)[number];
export type AccessRequestStatus = (typeof ACCESS_REQUEST_STATUSES)[number];

/** The section of the landing page that holds the form (linked from Login and Instagram). */
export const REQUEST_ACCESS_ANCHOR = "request-access";

/** The sign-up link in an invite: opens "Create account" with the code filled in. */
export function inviteLink(origin: string, code: string): string {
  return `${origin.replace(/\/+$/, "")}/login?invite=${encodeURIComponent(code)}`;
}

/** What the founder sends a coach whose request they accepted (WhatsApp or email). */
export function inviteMessage(name: string, origin: string, code: string): string {
  const firstName = name.trim().split(/\s+/)[0] || "there";
  return [
    `Hi ${firstName}, thanks for asking to try CoachOS AI. You're in!`,
    `Create your account here (your invite code is already filled in):`,
    inviteLink(origin, code),
    ``,
    `Your code, if you need it: ${code}. It works once, just for you.`,
  ].join("\n");
}

/** Reads ?invite=CODE from the sign-up link; anything that doesn't look like a code is ignored. */
export function inviteFromSearch(search: string): string | null {
  const value = new URLSearchParams(search).get("invite")?.trim() ?? "";
  return /^[A-Za-z0-9-]{8,64}$/.test(value) ? value.toUpperCase() : null;
}
