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
export const LEGAL_LAST_UPDATED = "5 November 2026 (draft)";

/** Shown wherever coaches enter client details during the beta. */
export const BETA_DATA_NOTICE =
  "Beta: please use first names or initials only. Keep injury notes to what matters for training (e.g. \"sore left knee\"): no diagnoses, medication, phone numbers, emails or ID numbers.";
export const CHECKIN_CONSENT_TEXT = "Your coach will see these answers.";
export const APP_VERSION = "1.0.0-beta";

/** Consent wording on the landing page's "Join the beta" form; bump the version when it changes. */
export const BETA_SIGNUP_CONSENT_VERSION = "2026-11-17-v1";
export const BETA_SIGNUP_CONSENT_TEXT = "Email me about the CoachOS AI beta. No spam; ask us to remove you any time.";
