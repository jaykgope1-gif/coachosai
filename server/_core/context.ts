import type { CreateExpressContextOptions } from "@trpc/server/adapters/express";
import type { Coach } from "../../drizzle/schema";
import type { Request } from "express";
import { readSessionToken, sessionStillValid, verifySessionToken } from "./auth";
import { getCoachById } from "../db";

/** The coach behind a request's session, or null if missing, expired or revoked. */
export async function coachFromRequest(req: Request): Promise<Coach | null> {
  const payload = verifySessionToken(readSessionToken(req));
  if (!payload) return null;
  const coach = await getCoachById(payload.coachId);
  if (!coach || !sessionStillValid(payload.iat, coach.sessionsValidAfter)) return null;
  return coach;
}

export type TrpcContext = {
  req: CreateExpressContextOptions["req"];
  res: CreateExpressContextOptions["res"];
  coach: Coach | null;
};

export async function createContext(
  opts: CreateExpressContextOptions
): Promise<TrpcContext> {
  let coach: Coach | null = null;
  try {
    coach = await coachFromRequest(opts.req);
  } catch {
    // Public procedures (login, the client check-in form) run without a coach.
    coach = null;
  }
  return {
    req: opts.req,
    res: opts.res,
    coach,
  };
}