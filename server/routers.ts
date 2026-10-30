import { randomBytes } from "node:crypto";
import { SESSION_COOKIE, UNAUTHED_ERR_MSG, MIN_PASSWORD_LENGTH } from "@shared/const";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { getSessionCookieOptions } from "./_core/cookies";
import { createSessionToken, hashPassword, verifyPassword } from "./_core/auth";
import { adminProcedure, protectedProcedure, publicProcedure, router } from "./_core/trpc";
import { AiUnavailableError, generateProgramDraft, summarizeCheckIn } from "./ai";
import { ensureDemoCoach } from "./seed";
import * as db from "./db";
import type { CheckInAnswers, ProgramDay } from "@shared/coach";
import { SUMMARY_PENDING_REASON } from "@shared/coach";
import { enforceLimit, requestIp } from "./limits";

const checkInAnswersSchema = z.object({
  energy: z.number().int().min(1).max(5),
  sessionsCompleted: z.number().int().min(0).max(30),
  sleep: z.number().int().min(1).max(5),
  pain: z.string().max(500).default(""),
  helpRequest: z.string().max(500).default(""),
});

const programInputSchema = z.object({
  clientId: z.number().int().positive(),
  goal: z.string().min(2).max(160),
  experienceLevel: z.string().min(2).max(40),
  daysPerWeek: z.number().int().min(1).max(7),
  equipment: z.string().min(1).max(255),
  injuriesNotes: z.string().max(1000).default(""),
  focusLift: z.string().min(1).max(80),
  instructions: z.string().max(1000).optional(),
});

const clientInputSchema = z.object({
  name: z.string().min(2).max(160),
  email: z.union([z.literal(""), z.string().email().max(320)]),
  goal: z.string().min(2).max(160),
  experienceLevel: z.string().min(2).max(40),
  daysPerWeek: z.number().int().min(1).max(7),
  equipment: z.string().min(1).max(255),
  injuriesNotes: z.string().max(1000),
});

function limited(
  kind: Parameters<typeof enforceLimit>[0],
  req: Parameters<typeof requestIp>[0],
  ...ids: Array<string | number>
) {
  try {
    enforceLimit(kind, requestIp(req), ...ids);
  } catch (error) {
    throw new TRPCError({
      code: "TOO_MANY_REQUESTS",
      message: error instanceof Error ? error.message : "Please try again later.",
    });
  }
}

const exerciseSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(160),
  sets: z.number().int().min(1).max(20),
  reps: z.string().min(1).max(40),
  notes: z.string().max(300).default(""),
});

const daySchema = z.object({
  id: z.string().min(1),
  day: z.string().min(1).max(60),
  focus: z.string().min(1).max(120),
  exercises: z.array(exerciseSchema).min(1).max(20),
});

function publicCoach(coach: { id: number; email: string; name: string; isAdmin: boolean }) {
  return { id: coach.id, email: coach.email, name: coach.name, isAdmin: coach.isAdmin };
}

function demoEnabled(): boolean {
  return process.env.COACHOS_DEMO_ENABLED === "true";
}

function makeInviteCode(): string {
  return `COACHOS-${randomBytes(16).toString("hex").toUpperCase()}`;
}

export const appRouter = router({
  auth: router({
    me: publicProcedure.query(({ ctx }) =>
      ctx.coach ? publicCoach(ctx.coach) : null
    ),

    signup: publicProcedure
      .input(
        z.object({
          name: z.string().min(2).max(160),
          email: z.string().email().max(320),
          password: z.string().min(MIN_PASSWORD_LENGTH).max(200),
          inviteCode: z.string().min(1).max(160),
        })
      )
      .mutation(async ({ ctx, input }) => {
        const invite = await db.consumeBetaInvite(input.inviteCode);
        if (!invite) {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "This invite code is invalid, expired, revoked, or already used.",
          });
        }
        const existing = await db.getCoachByEmail(input.email);
        if (existing) {
          throw new TRPCError({
            code: "CONFLICT",
            message: "An account already exists for that email. Log in instead.",
          });
        }
        const coach = await db.createCoach({
          email: input.email,
          name: input.name,
          passwordHash: hashPassword(input.password),
        });
        ctx.res.cookie(
          SESSION_COOKIE,
          createSessionToken(coach),
          getSessionCookieOptions(ctx.req)
        );
        return publicCoach(coach);
      }),

    login: publicProcedure
      .input(z.object({ email: z.string().email().max(320), password: z.string().min(1).max(200) }))
      .mutation(async ({ ctx, input }) => {
        limited("login", ctx.req);
        const coach = await db.getCoachByEmail(input.email);
        if (!coach || !verifyPassword(input.password, coach.passwordHash)) {
          throw new TRPCError({
            code: "UNAUTHORIZED",
            message: "That email and password combination did not match.",
          });
        }
        if (coach.isDemo && !demoEnabled()) {
          throw new TRPCError({ code: "FORBIDDEN", message: "This account is not available." });
        }
        await db.touchCoachLogin(coach.id);
        ctx.res.cookie(
          SESSION_COOKIE,
          createSessionToken(coach),
          getSessionCookieOptions(ctx.req)
        );
        return publicCoach(coach);
      }),

    /** One-click entry for beta testers: signs in to the shared demo roster. */
    demoLogin: publicProcedure.mutation(async ({ ctx }) => {
      if (!demoEnabled()) {
        throw new TRPCError({ code: "NOT_FOUND", message: "The demo account is not available." });
      }
      limited("demoLogin", ctx.req);
      const coach = await ensureDemoCoach();
      await db.touchCoachLogin(coach.id);
      ctx.res.cookie(
        SESSION_COOKIE,
        createSessionToken(coach),
        getSessionCookieOptions(ctx.req)
      );
      return publicCoach(coach);
    }),

    logout: publicProcedure.mutation(({ ctx }) => {
      ctx.res.clearCookie(SESSION_COOKIE, {
        ...getSessionCookieOptions(ctx.req),
        maxAge: -1,
      });
      return { success: true } as const;
    }),
  }),

  feedback: router({
    create: protectedProcedure
      .input(
        z.object({
          page: z.string().min(1).max(255),
          message: z.string().min(1).max(5000),
          rating: z.number().int().min(1).max(5).nullable().optional(),
          device: z.string().min(1).max(400),
        })
      )
      .mutation(async ({ ctx, input }) => {
        const id = await db.createFeedback({
          coachId: ctx.coach.id,
          page: input.page,
          message: input.message.trim(),
          rating: input.rating ?? null,
          device: input.device,
        });
        return { id };
      }),
  }),

  admin: router({
    invites: router({
      list: adminProcedure.query(() => db.listBetaInvites()),
      create: adminProcedure
        .input(
          z.object({
            label: z.string().min(1).max(160),
            maxUses: z.number().int().min(1).max(1).default(1),
            expiresAt: z.string().datetime().nullable().optional(),
          })
        )
        .mutation(({ input }) =>
          db.createBetaInvite({
            code: makeInviteCode(),
            label: input.label,
            maxUses: input.maxUses,
            expiresAt: input.expiresAt ? new Date(input.expiresAt) : null,
          })
        ),
      revoke: adminProcedure
        .input(z.object({ code: z.string().min(8).max(64) }))
        .mutation(async ({ input }) => ({ revoked: await db.revokeBetaInvite(input.code) })),
    }),
    feedback: adminProcedure.query(() => db.listFeedback()),
  }),

  clients: router({
    list: protectedProcedure.query(({ ctx }) => db.listClients(ctx.coach.id)),

    create: protectedProcedure
      .input(clientInputSchema)
      .mutation(async ({ ctx, input }) => ({ id: await db.createClient(ctx.coach.id, input) })),

    update: protectedProcedure
      .input(z.object({ clientId: z.number().int().positive(), data: clientInputSchema }))
      .mutation(async ({ ctx, input }) => {
        const client = await db.getClientRow(ctx.coach.id, input.clientId);
        if (!client) throw new TRPCError({ code: "NOT_FOUND", message: "That client is not on your roster." });
        await db.updateClient(ctx.coach.id, input.clientId, input.data);
        return { success: true } as const;
      }),

    startFresh: protectedProcedure.mutation(async ({ ctx }) => ({ removed: await db.deleteSampleClients(ctx.coach.id) })),

    detail: protectedProcedure
      .input(z.object({ clientId: z.number().int().positive() }))
      .query(async ({ ctx, input }) => {
        const detail = await db.getClientDetail(ctx.coach.id, input.clientId);
        if (!detail) {
          throw new TRPCError({ code: "NOT_FOUND", message: "That client is not on your roster." });
        }
        return detail;
      }),

    saveNotes: protectedProcedure
      .input(z.object({ clientId: z.number().int().positive(), body: z.string().max(5000) }))
      .mutation(async ({ ctx, input }) => {
        const client = await db.getClientRow(ctx.coach.id, input.clientId);
        if (!client) {
          throw new TRPCError({ code: "NOT_FOUND", message: "That client is not on your roster." });
        }
        return db.upsertCoachNotes(input.clientId, input.body);
      }),

    rotateCheckInLink: protectedProcedure
      .input(z.object({ clientId: z.number().int().positive() }))
      .mutation(async ({ ctx, input }) => {
        const token = await db.rotateCheckInToken(ctx.coach.id, input.clientId);
        if (!token) throw new TRPCError({ code: "NOT_FOUND", message: "That client is not on your roster." });
        return { token };
      }),
  }),

  programs: router({
    forClient: protectedProcedure
      .input(z.object({ clientId: z.number().int().positive() }))
      .query(({ ctx, input }) => db.listProgramsForClient(ctx.coach.id, input.clientId)),

    save: protectedProcedure
      .input(
        z.object({
          clientId: z.number().int().positive(),
          title: z.string().min(1).max(200),
          summary: z.string().max(2000).default(""),
          coachNotes: z.string().max(2000).default(""),
          days: z.array(daySchema).min(1).max(7),
          status: z.enum(["draft", "assigned"]),
        })
      )
      .mutation(async ({ ctx, input }) => {
        const client = await db.getClientRow(ctx.coach.id, input.clientId);
        if (!client) {
          throw new TRPCError({ code: "NOT_FOUND", message: "That client is not on your roster." });
        }
        return db.saveProgram({
          clientId: input.clientId,
          title: input.title,
          summary: input.summary,
          coachNotes: input.coachNotes,
          days: input.days as ProgramDay[],
          status: input.status,
        });
      }),

    revokeShare: protectedProcedure
      .input(z.object({ programId: z.number().int().positive() }))
      .mutation(async ({ ctx, input }) => {
        const revoked = await db.revokeProgramShare(ctx.coach.id, input.programId);
        if (!revoked) throw new TRPCError({ code: "NOT_FOUND", message: "That program is not on your roster." });
        return { revoked: true } as const;
      }),
  }),

  ai: router({
    generateProgram: protectedProcedure
      .input(programInputSchema)
      .mutation(async ({ ctx, input }) => {
        limited("aiProgram", ctx.req, ctx.coach.id);
        const client = await db.getClientRow(ctx.coach.id, input.clientId);
        if (!client) {
          throw new TRPCError({ code: "NOT_FOUND", message: "That client is not on your roster." });
        }
        try {
          const draft = await generateProgramDraft({
            clientName: client.name,
            goal: input.goal,
            experienceLevel: input.experienceLevel,
            daysPerWeek: input.daysPerWeek,
            equipment: input.equipment,
            injuriesNotes: input.injuriesNotes,
            focusLift: input.focusLift,
            coachInstructions: input.instructions,
          });
          return {
            title: draft.title,
            summary: draft.summary,
            coachNotes: draft.coachNotes,
            days: draft.days.map((day, dayIndex) => ({
              id: `d${dayIndex + 1}-${Date.now().toString(36)}`,
              day: day.day || `Day ${dayIndex + 1}`,
              focus: day.focus,
              exercises: day.exercises.map((exercise, index) => ({
                id: `e${dayIndex + 1}-${index}-${Date.now().toString(36)}`,
                name: exercise.name,
                sets: exercise.sets,
                reps: exercise.reps,
                notes: exercise.notes === "—" ? "" : exercise.notes,
              })),
            })),
          };
        } catch (error) {
          if (error instanceof AiUnavailableError) {
            throw new TRPCError({ code: "BAD_GATEWAY", message: error.message });
          }
          throw error;
        }
      }),
  }),

  checkIns: router({
    inbox: protectedProcedure.query(({ ctx }) => db.listCheckIns(ctx.coach.id)),

    forClient: protectedProcedure
      .input(z.object({ clientId: z.number().int().positive() }))
      .query(async ({ ctx, input }) => {
        const client = await db.getClientRow(ctx.coach.id, input.clientId);
        if (!client) return [];
        return db.listCheckIns(ctx.coach.id, input.clientId);
      }),

    markRead: protectedProcedure
      .input(z.object({ ids: z.array(z.number().int().positive()).max(100) }))
      .mutation(async ({ ctx, input }) => {
        await db.markCheckInsRead(ctx.coach.id, input.ids);
        return { success: true } as const;
      }),

    /** Re-runs a check-in through the model (real AI, not the seeded text). */
    resummarize: protectedProcedure
      .input(z.object({ checkInId: z.number().int().positive() }))
      .mutation(async ({ ctx, input }) => {
        limited("aiSummary", ctx.req, ctx.coach.id);
        const checkIn = await db.getCheckInById(ctx.coach.id, input.checkInId);
        if (!checkIn) {
          throw new TRPCError({ code: "NOT_FOUND", message: "That check-in is not on your roster." });
        }
        const client = await db.getClientRow(ctx.coach.id, checkIn.clientId);
        if (!client) {
          throw new TRPCError({ code: "NOT_FOUND", message: "That client is not on your roster." });
        }
        try {
          const result = await summarizeCheckIn({
            clientName: client.name,
            goal: client.goal,
            sessionsPlanned: client.daysPerWeek,
            answers: checkIn.answers,
            previousSummary: null,
          });
          await db.updateCheckInSummary(
            input.checkInId,
            result.summary,
            result.flag,
            result.flagReason
          );
          return {
            id: input.checkInId,
            summary: result.summary,
            flag: result.flag,
            flagReason: result.flagReason,
          };
        } catch (error) {
          if (error instanceof AiUnavailableError) {
            throw new TRPCError({ code: "BAD_GATEWAY", message: error.message });
          }
          throw error;
        }
      }),

    /** Public: the shareable client-facing form reads only the client's name. */
    form: publicProcedure
      .input(z.object({ token: z.string().min(8).max(64) }))
      .query(async ({ ctx, input }) => {
        limited("publicForm", ctx.req, input.token);
        const client = await db.getClientByToken(input.token);
        if (!client) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "This check-in link is no longer active. Ask your coach for a new one.",
          });
        }
        return {
          clientName: client.name,
          coachName: await db.getCoachName(client.coachId),
          goal: client.goal,
          daysPerWeek: client.daysPerWeek,
        };
      }),

    /** Public: a submission is summarised by the model, then lands in the inbox. */
    submit: publicProcedure
      .input(
        z.object({
          token: z.string().min(8).max(64),
          consent: z.literal(true),
          website: z.string().max(0).optional().default(""),
          answers: checkInAnswersSchema,
        })
      )
      .mutation(async ({ ctx, input }) => {
        limited("publicSubmit", ctx.req, input.token);
        if (input.website) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Please complete the form normally." });
        }
        const client = await db.getClientByToken(input.token);
        if (!client) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "This check-in link is no longer active. Ask your coach for a new one.",
          });
        }
        if (ctx.coach && ctx.coach.id !== client.coachId) {
          console.warn(
            "[Security] Cross-coach check-in submission denied",
            JSON.stringify({ actorCoachId: ctx.coach.id, targetCoachId: client.coachId, clientId: client.id })
          );
          throw new TRPCError({ code: "FORBIDDEN", message: "This check-in link is not available to this account." });
        }
        const answers = input.answers as CheckInAnswers;
        // Save the client's answers before calling the model, so an AI outage
        // can never lose a submission. It stays "summary pending" (and flagged)
        // until the summary succeeds here or the coach retries it.
        const checkInId = await db.createCheckIn({
          clientId: client.id,
          answers,
          summary: "",
          flag: "attention",
          flagReason: SUMMARY_PENDING_REASON,
          source: "form",
        });
        try {
          const result = await summarizeCheckIn({
            clientName: client.name,
            goal: client.goal,
            sessionsPlanned: client.daysPerWeek,
            answers,
            previousSummary: null,
          });
          await db.updateCheckInSummary(checkInId, result.summary, result.flag, result.flagReason);
          return { saved: true, summaryPending: false } as const;
        } catch (error) {
          console.warn(
            "[AI] Check-in saved with summary pending",
            JSON.stringify({
              checkInId,
              clientId: client.id,
              reason: error instanceof Error ? error.message : String(error),
            })
          );
          return { saved: true, summaryPending: true } as const;
        }
      }),
  }),

  publicPrograms: router({
    get: publicProcedure
      .input(z.object({ token: z.string().min(16).max(64) }))
      .query(async ({ input }) => {
        const program = await db.getPublicProgram(input.token);
        if (!program) {
          throw new TRPCError({ code: "NOT_FOUND", message: "This program link is no longer active." });
        }
        return program;
      }),
  }),
});

export type AppRouter = typeof appRouter;

export const UNAUTHED = UNAUTHED_ERR_MSG;
