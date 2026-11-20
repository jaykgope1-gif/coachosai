import type { Request } from "express";
import { MAX_PROGRAM_SAVES_PER_DAY } from "@shared/const";

/**
 * In-memory limits against abuse (reset on restart). The AI cost limits are
 * kept in the database instead: see aiBudget.ts.
 */
export type LimitKind =
  | "demoLogin"
  | "publicForm"
  | "publicSubmit"
  | "publicLogRead"
  | "publicLogWrite"
  | "publicPhotoUpload"
  | "login"
  | "loginAccount"
  | "signup"
  | "feedback"
  | "publicProgram"
  | "accessRequest"
  | "publicLinkMiss"
  | "signupGlobal"
  | "programSave"
  | "aiBurst";

type Bucket = { count: number; resetAt: number };

const WINDOW_MS: Record<LimitKind, number> = {
  demoLogin: 24 * 60 * 60 * 1000,
  publicForm: 60 * 60 * 1000,
  publicSubmit: 60 * 60 * 1000,
  publicLogRead: 60 * 60 * 1000,
  publicLogWrite: 60 * 60 * 1000,
  publicPhotoUpload: 60 * 60 * 1000,
  login: 15 * 60 * 1000,
  loginAccount: 60 * 60 * 1000,
  signup: 60 * 60 * 1000,
  feedback: 60 * 60 * 1000,
  publicProgram: 60 * 60 * 1000,
  accessRequest: 60 * 60 * 1000,
  publicLinkMiss: 60 * 60 * 1000,
  signupGlobal: 60 * 60 * 1000,
  programSave: 24 * 60 * 60 * 1000,
  aiBurst: 10 * 60 * 1000,
};

const MAX: Record<LimitKind, number> = {
  demoLogin: 20,
  publicForm: 60,
  publicSubmit: 5,
  publicLogRead: 120,
  publicLogWrite: 60,
  publicPhotoUpload: 10,
  login: 10,
  loginAccount: 20,
  signup: 10,
  feedback: 20,
  publicProgram: 120,
  accessRequest: 5,
  /** Wrong client/program links from one address: real clients tap real links, so this only stops guessing. */
  publicLinkMiss: 30,
  /** New accounts an hour across everyone: invites are the real cap, this stops a leaked batch of invites being used all at once. */
  signupGlobal: 20,
  programSave: MAX_PROGRAM_SAVES_PER_DAY,
  /** On top of the daily AI allowance: stops a stuck button or script burning it in seconds. */
  aiBurst: 30,
};

/** One map per kind of limit, so a flood of one kind can't push out the others. */
const buckets = new Map<LimitKind, Map<string, Bucket>>();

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
 * Each kind of limit remembers at most this many callers or links. Every
 * made-up link a stranger tries creates an entry, so without a ceiling a
 * flood of guesses fills the server's memory until it crashes.
 */
export const MAX_KEYS_PER_KIND = 20_000;

function bucketsFor(kind: LimitKind): Map<string, Bucket> {
  let map = buckets.get(kind);
  if (!map) buckets.set(kind, (map = new Map()));
  return map;
}

/** Called only when a kind is full: forget expired entries, then (if still full) the oldest tenth. */
function makeRoom(map: Map<string, Bucket>, now: number) {
  for (const [key, bucket] of map) if (bucket.resetAt <= now) map.delete(key);
  if (map.size < MAX_KEYS_PER_KIND) return;
  // A Map keeps insertion order, so the first keys are the oldest.
  let drop = Math.ceil(MAX_KEYS_PER_KIND / 10);
  for (const key of map.keys()) {
    if (drop-- <= 0) break;
    map.delete(key);
  }
}

function limitMessage(resetAt: number, now: number): string {
  const retryMinutes = Math.max(1, Math.ceil((resetAt - now) / 60000));
  return `You've reached the limit for now. Please try again in about ${retryMinutes} minute${retryMinutes === 1 ? "" : "s"}.`;
}

/** Counts one use; throws once the caller is over the limit. */
export function enforceLimit(kind: LimitKind, ...identifiers: Array<string | number>): void {
  const now = Date.now();
  const map = bucketsFor(kind);
  const key = identifiers.join(":");
  const current = map.get(key);
  if (!current || current.resetAt <= now) {
    if (!current && map.size >= MAX_KEYS_PER_KIND) makeRoom(map, now);
    map.delete(key);
    map.set(key, { count: 1, resetAt: now + WINDOW_MS[kind] });
    return;
  }
  if (current.count >= MAX[kind]) throw new Error(limitMessage(current.resetAt, now));
  current.count += 1;
}

/** Whether the caller is already over the limit, without counting this as a use. */
export function limitReached(kind: LimitKind, ...identifiers: Array<string | number>): string | null {
  const now = Date.now();
  const current = buckets.get(kind)?.get(identifiers.join(":"));
  return current && current.resetAt > now && current.count >= MAX[kind] ? limitMessage(current.resetAt, now) : null;
}

/** Counts one use without throwing (e.g. a wrong link, after the answer is already decided). */
export function countUse(kind: LimitKind, ...identifiers: Array<string | number>): void {
  try {
    enforceLimit(kind, ...identifiers);
  } catch {
    // Already over: nothing more to count.
  }
}

/** How many entries the limiter holds (for tests and the founder's health view). */
export function limiterEntries(): number {
  let total = 0;
  for (const map of buckets.values()) total += map.size;
  return total;
}

export function resetLimitsForTests(): void {
  buckets.clear();
}

export const limitDescription = {
  demoLogin: `${MAX.demoLogin} demo entries per IP per day`,
  publicForm: `${MAX.publicForm} form reads per token/IP per hour`,
  publicSubmit: `${MAX.publicSubmit} submissions per link per hour, from any address`,
  publicLogRead: `${MAX.publicLogRead} log page loads per token/IP per hour`,
  publicLogWrite: `${MAX.publicLogWrite} log saves/edits per token/IP per hour`,
  publicPhotoUpload: `${MAX.publicPhotoUpload} photo uploads per token/IP per hour`,
  login: `${MAX.login} login attempts per IP per 15 minutes`,
  loginAccount: `${MAX.loginAccount} login attempts per account per hour, from any address`,
  signup: `${MAX.signup} sign-up attempts per IP per hour`,
  feedback: `${MAX.feedback} feedback messages per coach per hour`,
  publicProgram: `${MAX.publicProgram} program page loads per link/IP per hour`,
  accessRequest: `${MAX.accessRequest} beta access requests per IP per hour`,
  programSave: `${MAX.programSave} program saves per coach per day`,
  signupGlobal: `${MAX.signupGlobal} new accounts an hour across the whole app`,
  publicLinkMiss: `${MAX.publicLinkMiss} wrong client or program links per IP per hour, then no more link lookups from it`,
  aiBurst: `${MAX.aiBurst} AI requests per coach per 10 minutes (plus the daily allowance)`,
} as const;
