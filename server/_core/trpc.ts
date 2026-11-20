import { SUPPORT_EMAIL, UNAUTHED_ERR_MSG } from "@shared/const";
import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import type { TrpcContext } from "./context";
import { requestIp } from "../limits";
import { friendlyValidationMessage } from "./validation";
import { lockdownRefusal } from "./lockdown";

const t = initTRPC.context<TrpcContext>().create({
  transformer: superjson,
  /**
   * Unexpected server failures (bugs, database outages) reach the screen as a
   * clear next step instead of a technical message; the details stay in the
   * server log (see errorLog.ts).
   */
  errorFormatter({ shape, error }) {
    // Input checks fail with a list of technical issues: show the first one in plain words.
    const cause = error.cause as { issues?: unknown } | undefined;
    if (error.code === "BAD_REQUEST" && cause && Array.isArray(cause.issues)) {
      return { ...shape, message: friendlyValidationMessage(cause.issues), data: { ...shape.data, stack: undefined } };
    }
    if (error.code !== "INTERNAL_SERVER_ERROR") return shape;
    return {
      ...shape,
      message: `Something went wrong on our side. Please try again in a minute; if it keeps happening, email ${SUPPORT_EMAIL}.`,
      data: { ...shape.data, stack: undefined },
    };
  },
});

export const router = t.router;

/** The kill switch (COACHOS_LOCKDOWN, see lockdown.ts) runs before every call. */
const respectLockdown = t.middleware(opts => {
  const refusal = lockdownRefusal(opts.path, Boolean(opts.ctx.coach?.isAdmin));
  if (refusal) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: refusal });
  return opts.next();
});

export const publicProcedure = t.procedure.use(respectLockdown);

/** Said when a logged-in coach can't be checked because the database is unreachable. */
export const SESSION_UNAVAILABLE_MSG =
  "We can't reach CoachOS's data right now, so nothing loaded. You're still logged in: please try again in a minute.";

const requireCoach = t.middleware(async opts => {
  const { ctx, next } = opts;
  if (!ctx.coach && ctx.sessionUnavailable) {
    throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: SESSION_UNAVAILABLE_MSG });
  }
  if (!ctx.coach) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: UNAUTHED_ERR_MSG });
  }
  return next({
    ctx: {
      ...ctx,
      coach: ctx.coach,
    },
  });
});

/** Every roster, program, note and inbox procedure is coach-scoped. */
export const protectedProcedure = publicProcedure.use(requireCoach);

/** Admin data is protected on the server; hiding a navigation link is not enough. */
export const adminProcedure = protectedProcedure.use(async opts => {
  if (!opts.ctx.coach.isAdmin) {
    console.warn(
      "[Security] Admin access denied",
      JSON.stringify({ path: opts.path, coachId: opts.ctx.coach.id, ip: requestIp(opts.ctx.req) })
    );
    throw new TRPCError({ code: "FORBIDDEN", message: "Admin access required." });
  }
  return opts.next();
});
