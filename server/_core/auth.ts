import { randomBytes, scryptSync, timingSafeEqual, createHmac } from "node:crypto";
import type { Request } from "express";
import { parse as parseCookieHeader } from "cookie";
import { DEVICE_COOKIE, DEVICE_TTL_MS, SESSION_COOKIE, SESSION_TTL_MS } from "@shared/const";

const SCRYPT_KEYLEN = 64;
const MIN_SECRET_LENGTH = 64;

/** Application sessions use their own protected secret, never a fallback. */
function signingSecret(): string {
  const secret = process.env.APP_SESSION_SECRET;
  if (!secret || secret.length < MIN_SECRET_LENGTH) {
    throw new Error(
      "[Startup] APP_SESSION_SECRET is required and must be at least 64 random characters"
    );
  }
  return secret;
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const digest = scryptSync(password, salt, SCRYPT_KEYLEN);
  return `scrypt$${salt.toString("hex")}$${digest.toString("hex")}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const salt = Buffer.from(parts[1], "hex");
  const expected = Buffer.from(parts[2], "hex");
  const actual = scryptSync(password, salt, expected.length || SCRYPT_KEYLEN);
  if (actual.length !== expected.length) return false;
  return timingSafeEqual(actual, expected);
}

export type SessionPayload = {
  coachId: number;
  email: string;
  /** Random id of this one session, so "Log out" can end it on the server. */
  sid: string;
  /** issued-at, milliseconds */
  iat: number;
  /** expires-at, milliseconds */
  exp: number;
};

function b64url(input: Buffer | string): string {
  return Buffer.from(input).toString("base64url");
}

export function createSessionToken(coach: { id: number; email: string }, issuedAt = Date.now()): string {
  const now = issuedAt;
  const payload: SessionPayload = {
    coachId: coach.id,
    email: coach.email,
    sid: randomBytes(16).toString("base64url"),
    iat: now,
    exp: now + SESSION_TTL_MS,
  };
  const body = b64url(JSON.stringify(payload));
  const signature = createHmac("sha256", signingSecret()).update(body).digest("base64url");
  return `${body}.${signature}`;
}

export function verifySessionToken(token: string | undefined | null): SessionPayload | null {
  if (!token) return null;
  const [body, signature] = token.split(".");
  if (!body || !signature) return null;
  const expected = createHmac("sha256", signingSecret()).update(body).digest("base64url");
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as SessionPayload;
    if (typeof payload.coachId !== "number" || typeof payload.exp !== "number") return null;
    // Sessions from before per-session logout existed have no id and can't be ended singly: refuse them.
    if (typeof payload.sid !== "string" || payload.sid.length < 16) return null;
    if (Date.now() > payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
}

/**
 * "Known device" pass: a long-lived, signed cookie set at each successful
 * login. When someone floods an account with wrong passwords, the account is
 * locked against new devices only, so the real coach can still log in from a
 * phone or laptop they've used before. It holds no secret and logs no one in:
 * the password is still needed.
 */
const DEVICE_PREFIX = "device.v1.";

export function createDeviceToken(coachId: number, issuedAt = Date.now()): string {
  const body = b64url(JSON.stringify({ coachId, iat: issuedAt, n: randomBytes(8).toString("base64url") }));
  // Signed with a different prefix, so a device pass can never pass as a session (or the other way round).
  const signature = createHmac("sha256", signingSecret()).update(DEVICE_PREFIX + body).digest("base64url");
  return `${body}.${signature}`;
}

export function isKnownDevice(token: string | undefined | null, coachId: number, now = Date.now()): boolean {
  if (!token) return false;
  const [body, signature] = token.split(".");
  if (!body || !signature) return false;
  const expected = createHmac("sha256", signingSecret()).update(DEVICE_PREFIX + body).digest("base64url");
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return false;
  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as { coachId?: unknown; iat?: unknown };
    return payload.coachId === coachId && typeof payload.iat === "number" && now - payload.iat < DEVICE_TTL_MS;
  } catch {
    return false;
  }
}

/** Reads the known-device pass from its cookie. */
export function readDeviceToken(req: Request): string | null {
  return parseCookieHeader(req.headers.cookie ?? "")[DEVICE_COOKIE] ?? null;
}

/**
 * A session is accepted only if it started at or after the coach's
 * sessionsValidAfter (set by "log out of all devices" and password changes).
 */
export function sessionStillValid(issuedAt: number, sessionsValidAfter: Date | null | undefined): boolean {
  return !sessionsValidAfter || issuedAt >= new Date(sessionsValidAfter).getTime();
}

/**
 * The cut-off for ending all sessions, rounded up to a whole second because the
 * database stores whole seconds. A new session for the current device is
 * issued at exactly this moment so it stays valid.
 */
export function sessionCutoff(now = Date.now()): Date {
  return new Date(Math.ceil(now / 1000) * 1000);
}

/** Reads the signed session token from the cookie, or the Bearer fallback. */
export function readSessionToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (header?.startsWith("Bearer ")) {
    const token = header.slice("Bearer ".length).trim();
    if (token) return token;
  }
  const cookies = parseCookieHeader(req.headers.cookie ?? "");
  return cookies[SESSION_COOKIE] ?? null;
}

export function assertSessionSecret(): void {
  // Fail closed before the listener starts. The platform JWT secret is not
  // used by this self-managed cookie session and is not a container input.
  const secret = process.env.APP_SESSION_SECRET;
  if (!secret || secret.length < MIN_SECRET_LENGTH) {
    throw new Error(
      "[Startup] APP_SESSION_SECRET is required and must be at least 64 random characters"
    );
  }
}
