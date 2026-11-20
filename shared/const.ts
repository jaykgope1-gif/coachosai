// CoachOS AI uses a self-managed email + password login (explicitly requested in
// the brief), so the session cookie is application-owned rather than the
// platform's OAuth session cookie.
export const SESSION_COOKIE = "coachos_session";
/** Coaches sign in again after a week; "Log out" ends a session at once. */
export const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7;
export const UNAUTHED_ERR_MSG = "Please log in (10001)";
export const MIN_PASSWORD_LENGTH = 8;

/** Every historical roster row carries this label in the UI. */
export const SAMPLE_DATA_LABEL = "Sample data";

/** Demo account shown on the login screen so beta testers get in with one click. */
export const DEMO_COACH_EMAIL = "coach@coachos.ai";
export const DEMO_COACH_NAME = "Jay Mercer";
export const INVITE_CODE_ENV = "COACHOS_INVITE_CODE";
export const CHECKIN_HONEYPOT_FIELD = "website";
/**
 * The one place to change the support contact: it appears on the Support,
 * Privacy and Terms pages and in error messages.
 */
export const SUPPORT_EMAIL = "jaydenkgope@gmail.com";
/** Shown on the Terms and Privacy pages; update whenever their wording changes. */
export const LEGAL_LAST_UPDATED = "20 November 2026 (draft)";

/** Shown wherever coaches enter client details during the beta. */
export const BETA_DATA_NOTICE =
  "Beta: please use first names or initials only. Keep injury notes to what matters for training (e.g. \"sore left knee\"): no diagnoses, medication, phone numbers, emails or ID numbers.";
/** Longest answer a client can type in each check-in text box. */
export const CHECKIN_TEXT_MAX = 500;
/**
 * What a client agrees to before each check-in is sent (POPIA: check-ins can
 * hold health information, and the AI summary is written by Google Gemini).
 * Bump the version when the wording changes.
 */
export const CHECKIN_CONSENT_VERSION = "2026-11-19";
export function checkInConsentText(coachName: string): string {
  const coach = coachName.trim().split(/\s+/)[0] || "my coach";
  return `I agree that ${coach} will see these answers, and that CoachOS uses AI (Google Gemini) to write a short summary of them for ${coach}. My answers may include health information, like pain or injuries.`;
}
export const APP_VERSION = "1.0.0-beta";

/** Daily AI allowance per coach (see server/aiBudget.ts). */
export const AI_REQUESTS_PER_COACH_PER_DAY = { program: 12, summary: 60 } as const;

/** Calls the app bundles into one web request; the server refuses bigger bundles. */
export const MAX_BATCH_CALLS = 10;

/** "Known device" cookie: lets a coach log in from a device they've used before even while their account is locked by someone else's wrong guesses. */
export const DEVICE_COOKIE = "coachos_device";
export const DEVICE_TTL_MS = 180 * 24 * 60 * 60 * 1000;

/** Beta caps so one account can't fill the database. Far above real use. */
export const MAX_CLIENTS_PER_COACH = 200;
export const MAX_PROGRAM_SAVES_PER_DAY = 100;
