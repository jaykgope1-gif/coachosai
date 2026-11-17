import type { Request } from "express";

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
  | "export"
  | "passwordResetRequest"
  | "passwordResetEmail"
  | "passwordResetSubmit"
  | "betaSignup"
  | "logoUpload"
  | "clientImport";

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
  export: 60 * 60 * 1000,
  passwordResetRequest: 15 * 60 * 1000,
  passwordResetEmail: 60 * 60 * 1000,
  passwordResetSubmit: 15 * 60 * 1000,
  betaSignup: 60 * 60 * 1000,
  logoUpload: 60 * 60 * 1000,
  clientImport: 60 * 60 * 1000,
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
  export: 10,
  passwordResetRequest: 5,
  passwordResetEmail: 3,
  passwordResetSubmit: 10,
  betaSignup: 5,
  logoUpload: 10,
  clientImport: 20,
};

const buckets = new Map<string, Bucket>();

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

/** Above this many buckets, expired ones are swept so made-up tokens can't grow memory forever. */
const SWEEP_AT = 10_000;

function sweepExpired(now: number) {
  for (const [key, bucket] of buckets) if (bucket.resetAt <= now) buckets.delete(key);
}

export function enforceLimit(kind: LimitKind, ...identifiers: Array<string | number>): void {
  const now = Date.now();
  if (buckets.size >= SWEEP_AT) sweepExpired(now);
  const key = `${kind}:${identifiers.join(":")}`;
  const current = buckets.get(key);
  if (!current || current.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + WINDOW_MS[kind] });
    return;
  }
  if (current.count >= MAX[kind]) {
    const retryMinutes = Math.max(1, Math.ceil((current.resetAt - now) / 60000));
    throw new Error(
      `You've reached the limit for now. Please try again in about ${retryMinutes} minute${retryMinutes === 1 ? "" : "s"}.`
    );
  }
  current.count += 1;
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
  export: `${MAX.export} data exports per coach per hour`,
  passwordResetRequest: `${MAX.passwordResetRequest} "forgot password" requests per IP per 15 minutes`,
  passwordResetEmail: `${MAX.passwordResetEmail} reset emails per address per hour (extra requests are silently dropped)`,
  passwordResetSubmit: `${MAX.passwordResetSubmit} new-password attempts per IP per 15 minutes`,
  betaSignup: `${MAX.betaSignup} beta sign-ups per IP per hour`,
  logoUpload: `${MAX.logoUpload} logo uploads per coach per hour`,
  clientImport: `${MAX.clientImport} CSV imports (up to 200 clients each) per coach per hour`,
} as const;
