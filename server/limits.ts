import type { Request } from "express";

/**
 * In-memory limits against abuse (reset on restart). The AI cost limits are
 * kept in the database instead: see aiBudget.ts.
 */
export type LimitKind =
  | "demoLogin"
  | "publicForm"
  | "publicSubmit"
  | "publicSubmitDaily"
  | "publicLogRead"
  | "publicLogWrite"
  | "publicPhotoUpload"
  | "publicProgram"
  | "publicAnyIp"
  | "login"
  | "signup";

type Bucket = { count: number; resetAt: number };

const HOUR = 60 * 60 * 1000;

const WINDOW_MS: Record<LimitKind, number> = {
  demoLogin: 24 * HOUR,
  publicForm: HOUR,
  publicSubmit: HOUR,
  publicSubmitDaily: 24 * HOUR,
  publicLogRead: HOUR,
  publicLogWrite: HOUR,
  publicPhotoUpload: HOUR,
  publicProgram: HOUR,
  publicAnyIp: HOUR,
  login: 15 * 60 * 1000,
  signup: HOUR,
};

const MAX: Record<LimitKind, number> = {
  demoLogin: 20,
  publicForm: 60,
  publicSubmit: 5,
  publicSubmitDaily: 10,
  publicLogRead: 120,
  publicLogWrite: 60,
  publicPhotoUpload: 10,
  publicProgram: 120,
  /** Every request to any client or program link from one address, whatever the link (made-up ones included). */
  publicAnyIp: 600,
  login: 10,
  signup: 10,
};

/**
 * Hard ceiling on remembered buckets. Each address can only create a few
 * hundred an hour (publicAnyIp), so this is only reached by a wide attack;
 * then the oldest buckets are dropped instead of memory growing.
 */
const MAX_BUCKETS = 50_000;
const SWEEP_EVERY_MS = 60 * 1000;

const buckets = new Map<string, Bucket>();
let lastSweep = 0;

/**
 * Client IP as resolved by Express. `X-Forwarded-For` is only honoured for the
 * proxy hops configured with `trust proxy` (see `parseTrustProxy`); otherwise a
 * caller could put any address in the header and get a fresh rate-limit bucket.
 */
export function requestIp(req: Request): string {
  return req.ip || req.socket?.remoteAddress || "unknown";
}

/**
 * Parses TRUST_PROXY into an Express `trust proxy` value.
 * - unset / "" / "false" / "0": trust no proxy (direct connections, local dev)
 * - a whole number N: trust exactly N proxy hops in front of the app (e.g. "1")
 * - anything else: passed through as addresses/CIDRs/presets ("loopback", "10.0.0.0/8")
 * "true" is refused: it trusts every hop, which reopens the spoofing hole.
 */
export function parseTrustProxy(value: string | undefined): boolean | number | string {
  const raw = (value ?? "").trim();
  if (!raw || raw.toLowerCase() === "false" || raw === "0") return false;
  if (raw.toLowerCase() === "true") {
    throw new Error(
      "[Startup] TRUST_PROXY=true would trust a client-supplied X-Forwarded-For. Set the number of proxy hops (usually 1) instead."
    );
  }
  if (/^\d+$/.test(raw)) return Number(raw);
  return raw;
}

/**
 * Removes expired buckets at most once a minute (never on every request), and
 * drops the oldest ones if the map is still at its ceiling.
 */
function keepMemoryBounded(now: number) {
  if (now - lastSweep >= SWEEP_EVERY_MS) {
    lastSweep = now;
    for (const [key, bucket] of buckets) if (bucket.resetAt <= now) buckets.delete(key);
    for (const [key, entry] of loginFailures) if (entry.resetAt <= now) loginFailures.delete(key);
  }
  if (buckets.size >= MAX_BUCKETS) {
    let drop = Math.ceil(MAX_BUCKETS / 10);
    for (const key of buckets.keys()) {
      buckets.delete(key);
      if (--drop <= 0) break;
    }
  }
}

function retryMessage(resetAt: number, now: number): string {
  const retryMinutes = Math.max(1, Math.ceil((resetAt - now) / 60000));
  return `You've reached the limit for now. Please try again in about ${retryMinutes} minute${retryMinutes === 1 ? "" : "s"}.`;
}

export function enforceLimit(kind: LimitKind, ...identifiers: Array<string | number>): void {
  const now = Date.now();
  keepMemoryBounded(now);
  const key = `${kind}:${identifiers.join(":")}`;
  const current = buckets.get(key);
  if (!current || current.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + WINDOW_MS[kind] });
    return;
  }
  if (current.count >= MAX[kind]) throw new Error(retryMessage(current.resetAt, now));
  current.count += 1;
}

/* ------------------------------------------------- failed logins per account */

/**
 * Only FAILED logins count against an account, so nobody can lock a coach out
 * just by trying their email. Past SOFT failures in an hour, the account only
 * accepts the right password from an address it has logged in from before
 * (the coach's own devices keep working); past HARD failures it is closed to
 * everyone until the hour is up.
 */
export const LOGIN_FAILURES_SOFT = 20;
export const LOGIN_FAILURES_HARD = 200;
const LOGIN_FAILURE_WINDOW_MS = HOUR;
const KNOWN_ADDRESS_MS = 30 * 24 * HOUR;
const MAX_KNOWN_ADDRESSES = 10_000;

const loginFailures = new Map<string, { count: number; resetAt: number }>();
/** account -> addresses that logged in successfully, with when they were last seen. */
const knownAddresses = new Map<string, Map<string, number>>();

/** Throws if this account can't be tried from this address right now. Counts nothing. */
export function checkLoginAllowed(account: string, ip: string, now = Date.now()): void {
  const failures = loginFailures.get(account);
  if (!failures || failures.resetAt <= now || failures.count < LOGIN_FAILURES_SOFT) return;
  const seen = knownAddresses.get(account)?.get(ip);
  const known = seen !== undefined && now - seen < KNOWN_ADDRESS_MS;
  if (failures.count < LOGIN_FAILURES_HARD && known) return;
  throw new Error(
    `There have been too many wrong passwords for this account. Please try again in about ${Math.max(1, Math.ceil((failures.resetAt - now) / 60000))} minutes from a device you've used before, or email support.`
  );
}

export function recordLoginFailure(account: string, now = Date.now()): void {
  keepMemoryBounded(now);
  const current = loginFailures.get(account);
  if (!current || current.resetAt <= now) loginFailures.set(account, { count: 1, resetAt: now + LOGIN_FAILURE_WINDOW_MS });
  else current.count += 1;
}

export function recordLoginSuccess(account: string, ip: string, now = Date.now()): void {
  let addresses = knownAddresses.get(account);
  if (!addresses) {
    if (knownAddresses.size >= MAX_KNOWN_ADDRESSES) knownAddresses.delete(knownAddresses.keys().next().value!);
    addresses = new Map();
    knownAddresses.set(account, addresses);
  }
  addresses.delete(ip);
  addresses.set(ip, now);
  while (addresses.size > 10) addresses.delete(addresses.keys().next().value!);
}

export function resetLimitsForTests(): void {
  buckets.clear();
  loginFailures.clear();
  knownAddresses.clear();
  lastSweep = 0;
}

/** For tests: how many buckets are held. */
export function bucketCountForTests(): number {
  return buckets.size;
}

export const limitDescription = {
  demoLogin: `${MAX.demoLogin} demo entries per IP per day`,
  publicForm: `${MAX.publicForm} form reads per token/IP per hour`,
  publicSubmit: `${MAX.publicSubmit} submissions per link per hour, from any address`,
  publicSubmitDaily: `${MAX.publicSubmitDaily} submissions per link per day, from any address`,
  publicLogRead: `${MAX.publicLogRead} log page loads per token/IP per hour`,
  publicLogWrite: `${MAX.publicLogWrite} log saves/edits per token/IP per hour`,
  publicPhotoUpload: `${MAX.publicPhotoUpload} photo uploads per token/IP per hour`,
  publicProgram: `${MAX.publicProgram} program page loads per IP per hour`,
  publicAnyIp: `${MAX.publicAnyIp} client/program link requests per IP per hour, across all links`,
  login: `${MAX.login} login attempts per IP per 15 minutes`,
  signup: `${MAX.signup} sign-up attempts per IP per hour`,
  loginAccount: `${LOGIN_FAILURES_SOFT} wrong passwords per account per hour, then only from known devices (closed at ${LOGIN_FAILURES_HARD})`,
} as const;
