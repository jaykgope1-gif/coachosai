import type { CreateExpressContextOptions } from "@trpc/server/adapters/express";
import type { Coach } from "../../drizzle/schema";
import type { Request } from "express";
import { readSessionToken, sessionStillValid, verifySessionToken } from "./auth";
import { getCoachById, isSessionRevoked } from "../db";

/**
 * The coach behind a request's session, or null if missing, expired, logged
 * out or revoked. Throws when the database can't be reached, so callers can
 * tell "not logged in" apart from "can't check right now".
 */
export async function coachFromRequest(req: Request): Promise<Coach | null> {
  const payload = verifySessionToken(readSessionToken(req));
  if (!payload) return null;
  const [coach, revoked] = await Promise.all([getCoachById(payload.coachId), isSessionRevoked(payload.sid)]);
  if (!coach || revoked || !sessionStillValid(payload.iat, coach.sessionsValidAfter)) return null;
  return coach;
}

export type TrpcContext = {
  req: CreateExpressContextOptions["req"];
  res: CreateExpressContextOptions["res"];
  coach: Coach | null;
  /**
   * True when the request carried a session but the database couldn't be
   * reached to check it. Coach-only calls then say "try again" instead of
   * treating a logged-in coach as logged out.
   */
  sessionUnavailable?: boolean;
};

export async function createContext(
  opts: CreateExpressContextOptions
): Promise<TrpcContext> {
  let coach: Coach | null = null;
  let sessionUnavailable = false;
  try {
    coach = await coachFromRequest(opts.req);
  } catch (error) {
    // Public procedures (login, the client check-in form) run without a coach.
    sessionUnavailable = true;
    console.error("[Auth] Session check failed:", error instanceof Error ? error.message : String(error));
  }
  return {
    req: opts.req,
    res: opts.res,
    coach,
    sessionUnavailable,
  };
}
