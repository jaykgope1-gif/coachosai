import type { CreateExpressContextOptions } from "@trpc/server/adapters/express";
import type { Coach } from "../../drizzle/schema";
import { readSessionToken, verifySessionToken } from "./auth";
import { getCoachById } from "../db";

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
    const payload = verifySessionToken(readSessionToken(opts.req));
    if (payload) {
      coach = (await getCoachById(payload.coachId)) ?? null;
    }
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