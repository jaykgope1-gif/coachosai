import { SUPPORT_EMAIL, UNAUTHED_ERR_MSG } from "@shared/const";
import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import type { TrpcContext } from "./context";
import { requestIp } from "../limits";

const t = initTRPC.context<TrpcContext>().create({
  transformer: superjson,
  /**
   * Unexpected server failures (bugs, database outages) reach the screen as a
   * clear next step instead of a technical message; the details stay in the
   * server log (see errorLog.ts).
   */
  errorFormatter({ shape, error }) {
    if (error.code !== "INTERNAL_SERVER_ERROR") return shape;
    return {
      ...shape,
      message: `Something went wrong on our side. Please try again in a minute; if it keeps happening, email ${SUPPORT_EMAIL}.`,
      data: { ...shape.data, stack: undefined },
    };
  },
});

export const router = t.router;
export const publicProcedure = t.procedure;

const requireCoach = t.middleware(async opts => {
  const { ctx, next } = opts;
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
export const protectedProcedure = t.procedure.use(requireCoach);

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
