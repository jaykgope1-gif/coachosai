import { randomBytes } from "node:crypto";
import { CHECKIN_TEXT_MAX, MAX_CLIENTS_PER_COACH, SUPPORT_EMAIL, DEVICE_COOKIE, SESSION_COOKIE, UNAUTHED_ERR_MSG, MIN_PASSWORD_LENGTH } from "@shared/const";
import { PROGRAM_LIMITS } from "@shared/programRules";
import { parseWhatsAppNumber } from "@shared/whatsapp";
import { CLIENT_COUNTS, COACHING_TYPES } from "@shared/access";
import { DISAPPOINTMENT, PRICING_SURVEY_AFTER_DAYS, PRICING_SURVEY_PAGE, PRICING_SURVEY_PRICE, WOULD_PAY, formatSurveyMessage } from "@shared/beta";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { getDeviceCookieOptions, getSessionCookieOptions } from "./_core/cookies";
import { sendAlert } from "./_core/errorLog";
import {
  createDeviceToken,
  createSessionToken,
  hashPassword,
  isKnownDevice,
  readDeviceToken,
  readSessionToken,
  sessionCutoff,
  verifyPassword,
  verifySessionToken,
} from "./_core/auth";
import { SESSION_UNAVAILABLE_MSG, adminProcedure, protectedProcedure, publicProcedure, router } from "./_core/trpc";
import { AiUnavailableError, REPLY_TONES, draftCheckInReply, draftDropOffNudge, generateProgramDraft, summarizeCheckIn } from "./ai";
import { ensureDemoCoach } from "./seed";
import * as db from "./db";
import type { CheckInAnswers, ProgramDay } from "@shared/coach";
import { SUMMARY_PENDING_REASON } from "@shared/coach";
import { countUse, enforceLimit, limitReached, requestIp } from "./limits";
import { noteEvent } from "./spikes";
import { recordActivity } from "./activity";
import { ACTIVITY_FILTERS } from "@shared/activity";
import { AiLimitError, reserveAiRequest, type AiKind } from "./aiBudget";
import { summarizeSavedCheckIn } from "./checkInSummaries";
import { ruleFlagReasons } from "./checkInRules";

/** Identical answers from the same client within this long count as one check-in. */
const DUPLICATE_WINDOW_MS = 30 * 60 * 1000;
import { MAX_PHOTOS_PER_CLIENT, photosEnabled } from "./photos";
import { listPhotosWithLinks, processPhotoDeletions } from "./photoService";
import {
  CLIENT_HISTORY_DAYS,
  MAX_ENTRIES_PER_CLIENT_PER_DAY,
  bodyweightInputSchema,
  liftInputSchema,
  sameExercise,
  shiftIsoDays,
  todayIso,
} from "./logs";

const checkInAnswersSchema = z.object({
  energy: z.number().int().min(1).max(5),
  sessionsCompleted: z.number().int().min(0).max(30),
  sleep: z.number().int().min(1).max(5),
  pain: z.string().max(CHECKIN_TEXT_MAX).default(""),
  helpRequest: z.string().max(CHECKIN_TEXT_MAX).default(""),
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
  /** The exercise whose logged weights feed the progress chart. */
  focusLift: z.string().trim().min(2).max(80).optional(),
  /** Optional; stored as international digits. Left out = unchanged on edit. */
  whatsappNumber: z
    .string()
    .max(40)
    .optional()
    .transform((value, ctx) => {
      if (value === undefined) return undefined;
      const parsed = parseWhatsAppNumber(value);
      if (!parsed.ok) {
        ctx.addIssue({ code: "custom", message: parsed.message });
        return z.NEVER;
      }
      return parsed.number;
    }),
});

function limited(
  kind: Parameters<typeof enforceLimit>[0],
  req: Parameters<typeof requestIp>[0] | null,
  ...ids: Array<string | number>
) {
  try {
    // A null request means the limit is per id only, whatever address it comes from.
    if (req) enforceLimit(kind, requestIp(req), ...ids);
    else enforceLimit(kind, ...ids);
  } catch (error) {
    throw new TRPCError({
      code: "TOO_MANY_REQUESTS",
      message: error instanceof Error ? error.message : "Please try again later.",
    });
  }
}

/** Counts an AI request against the coach's daily allowance (and the global one). */
async function aiAllowance(coachId: number, kind: AiKind) {
  limited("aiBurst", null, coachId);
  try {
    await reserveAiRequest(coachId, kind);
  } catch (error) {
    if (error instanceof AiLimitError) throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: error.message });
    throw error;
  }
}

const tokenInput = z.object({ token: z.string().min(8).max(64) });

/** The client behind a logging link, refusing revoked links and other coaches' sessions. */
/**
 * Stops one address from guessing private links. Real clients tap the link
 * their coach sent, so only guessing produces many wrong links; after
 * MAX.publicLinkMiss of them the address can't look up any link for an hour.
 * Call it before anything else in a public link procedure.
 */
function stopLinkGuessing(req: Parameters<typeof requestIp>[0]) {
  const blocked = limitReached("publicLinkMiss", requestIp(req));
  if (blocked) throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: blocked });
}

/** Looks something up by its private link, counting a wrong link against the caller's address. */
async function byLink<T>(req: Parameters<typeof requestIp>[0], lookup: () => Promise<T | null | undefined>): Promise<T | null> {
  const found = await lookup();
  if (!found) {
    countUse("publicLinkMiss", requestIp(req));
    if (limitReached("publicLinkMiss", requestIp(req))) noteEvent("linkGuessing");
  }
  return found ?? null;
}

const clientByLink = (req: Parameters<typeof requestIp>[0], token: string) => byLink(req, () => db.getClientByToken(token));

async function clientForLogLink(ctx: { req: Parameters<typeof requestIp>[0]; coach: { id: number } | null }, token: string) {
  const client = await clientByLink(ctx.req, token);
  if (!client) {
    throw new TRPCError({
      code: "NOT_FOUND",
      message: "This link is no longer active. Ask your coach for a new one.",
    });
  }
  if (ctx.coach && ctx.coach.id !== client.coachId) {
    throw new TRPCError({ code: "FORBIDDEN", message: "This link is not available to this account." });
  }
  return client;
}

/** Validates a log entry and reports the first problem in plain words. */
function parseEntry<T extends z.ZodType>(schema: T, value: unknown): z.output<T> {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: result.error.issues[0]?.message ?? "Please check the entry and try again.",
    });
  }
  return result.data;
}

async function enforceDailyLogCap(clientId: number) {
  if ((await db.countClientEntriesToday(clientId)) >= MAX_ENTRIES_PER_CLIENT_PER_DAY) {
    throw new TRPCError({
      code: "TOO_MANY_REQUESTS",
      message: "That's the most entries we can take today. Please try again tomorrow.",
    });
  }
}

function entryLocked() {
  return new TRPCError({
    code: "NOT_FOUND",
    message: "That entry can't be changed any more. Entries can be fixed for 24 hours; ask your coach after that.",
  });
}

/** Distinct exercise names, first spelling wins, ignoring case and spacing. */
function uniqueExercises(names: string[]): string[] {
  const out: string[] = [];
  for (const name of names) {
    const trimmed = name?.trim();
    if (!trimmed || trimmed === "Key lift") continue;
    if (!out.some(existing => sameExercise(existing, trimmed))) out.push(trimmed);
  }
  return out.slice(0, 40);
}

const exerciseSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(PROGRAM_LIMITS.exerciseName),
  sets: z.number().int().min(1).max(PROGRAM_LIMITS.sets),
  reps: z.string().min(1).max(PROGRAM_LIMITS.reps),
  notes: z.string().max(PROGRAM_LIMITS.notes).default(""),
});

const daySchema = z.object({
  id: z.string().min(1),
  day: z.string().min(1).max(PROGRAM_LIMITS.dayLabel),
  // Optional: "Add training day" starts it empty and the AI sometimes leaves it out.
  focus: z.string().max(PROGRAM_LIMITS.focus).default(""),
  exercises: z.array(exerciseSchema).min(1).max(PROGRAM_LIMITS.exercisesPerDay),
});

function publicCoach(coach: { id: number; email: string; name: string; isAdmin: boolean }) {
  return { id: coach.id, email: coach.email, name: coach.name, isAdmin: coach.isAdmin };
}

let cachedUnknownAccountHash: string | null = null;
/** A real scrypt hash of a random password, made once, used when no account matches. */
function unknownAccountHash(): string {
  cachedUnknownAccountHash ??= hashPassword(randomBytes(24).toString("hex"));
  return cachedUnknownAccountHash;
}

function demoEnabled(): boolean {
  return process.env.COACHOS_DEMO_ENABLED === "true";
}

/** 16 characters without look-alikes (no 0/O, 1/l/I), easy to read out or type. */
function makeTemporaryPassword(): string {
  const alphabet = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = randomBytes(16);
  return Array.from(bytes, byte => alphabet[byte % alphabet.length]).join("");
}

const INVITE_REFUSED_MSG =
  "This invite code isn't valid for this email. It may be used up, revoked or expired, or meant for a different email address.";

function makeInviteCode(): string {
  return `COACHOS-${randomBytes(16).toString("hex").toUpperCase()}`;
}

export const appRouter = router({
  auth: router({
    me: publicProcedure.query(({ ctx }) => {
      // Don't report "logged out" just because the database is unreachable.
      if (!ctx.coach && ctx.sessionUnavailable) {
        throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: SESSION_UNAVAILABLE_MSG });
      }
      return ctx.coach ? publicCoach(ctx.coach) : null;
    }),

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
        limited("signup", ctx.req);
        const full = limitReached("signupGlobal", "all");
        if (full) throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Lots of people are signing up right now. Please try again in a little while." });
        // The invite is checked first, with one message for every way it can be
        // wrong, so sign-up can't be used to find out which emails have accounts.
        if (!(await db.isInviteUsable(input.inviteCode, input.email))) {
          throw new TRPCError({ code: "FORBIDDEN", message: INVITE_REFUSED_MSG });
        }
        // Then the email, so an existing account never uses up an invite.
        if (await db.getCoachByEmail(input.email)) {
          throw new TRPCError({ code: "CONFLICT", message: "An account already exists for that email. Log in instead." });
        }
        const invite = await db.consumeBetaInvite(input.inviteCode, input.email);
        if (!invite) throw new TRPCError({ code: "FORBIDDEN", message: INVITE_REFUSED_MSG });
        let coach;
        try {
          coach = await db.createCoach({
            email: input.email,
            name: input.name,
            passwordHash: hashPassword(input.password),
          });
        } catch (error) {
          // e.g. the same email signing up twice at once: give the invite back.
          await db.releaseBetaInvite(invite.code);
          if (await db.getCoachByEmail(input.email)) {
            throw new TRPCError({ code: "CONFLICT", message: "An account already exists for that email. Log in instead." });
          }
          throw error;
        }
        countUse("signupGlobal", "all");
        noteEvent("signup");
        recordActivity(ctx.req, "signup", coach.id);
        ctx.res.cookie(
          SESSION_COOKIE,
          createSessionToken(coach),
          getSessionCookieOptions(ctx.req)
        );
        ctx.res.cookie(DEVICE_COOKIE, createDeviceToken(coach.id), getDeviceCookieOptions(ctx.req));
        return publicCoach(coach);
      }),

    login: publicProcedure
      .input(z.object({ email: z.string().email().max(320), password: z.string().min(1).max(200) }))
      .mutation(async ({ ctx, input }) => {
        limited("login", ctx.req);
        const email = input.email.trim().toLowerCase();
        const coach = await db.getCoachByEmail(input.email);
        // Wrong passwords for one account, from any address. Too many lock the
        // account, but not on devices this coach has logged in from before, so
        // a stranger's guesses can't lock the real coach out.
        const locked = limitReached("loginAccount", email);
        if (locked && !(coach && isKnownDevice(readDeviceToken(ctx.req), coach.id))) {
          recordActivity(ctx.req, "login_locked", coach?.id ?? null, coach ? "" : "no account with that email");
          throw new TRPCError({
            code: "TOO_MANY_REQUESTS",
            message: `${locked} You can still log in on a phone or computer you've used CoachOS on before.`,
          });
        }
        // Check a password even when there's no such account, so the answer takes
        // as long either way and doesn't reveal which emails are coaches.
        const passwordOk = verifyPassword(input.password, coach?.passwordHash ?? unknownAccountHash());
        if (!coach || !passwordOk) {
          noteEvent("loginFailed");
          recordActivity(ctx.req, "login_failed", coach?.id ?? null, coach ? "" : "no account with that email");
          countUse("loginAccount", email);
          if (!locked && limitReached("loginAccount", email)) {
            // No email or name in the alert: just that it's happening.
            void sendAlert("login-lock", "An account was locked after 20 wrong passwords in an hour (someone may be guessing). The coach can still log in from devices they've used before.");
          }
          throw new TRPCError({
            code: "UNAUTHORIZED",
            message: "That email and password combination did not match.",
          });
        }
        if (coach.isDemo && !demoEnabled()) {
          throw new TRPCError({ code: "FORBIDDEN", message: "This account is not available." });
        }
        await db.touchCoachLogin(coach.id);
        recordActivity(ctx.req, "login", coach.id);
        ctx.res.cookie(
          SESSION_COOKIE,
          createSessionToken(coach),
          getSessionCookieOptions(ctx.req)
        );
        ctx.res.cookie(DEVICE_COOKIE, createDeviceToken(coach.id), getDeviceCookieOptions(ctx.req));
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

    /** Ends this session on the server too, so a copied cookie stops working. */
    logout: publicProcedure.mutation(async ({ ctx }) => {
      const session = verifySessionToken(readSessionToken(ctx.req));
      if (session) {
        recordActivity(ctx.req, "logout", session.coachId);
        await db.revokeSession(session.sid, new Date(session.exp)).catch(error =>
          console.error("[Auth] Could not end the session on the server:", error instanceof Error ? error.message : String(error))
        );
      }
      ctx.res.clearCookie(SESSION_COOKIE, {
        ...getSessionCookieOptions(ctx.req),
        maxAge: -1,
      });
      return { success: true } as const;
    }),
  }),

  account: router({
    /** Changes the password and signs out every other device; this device stays signed in. */
    changePassword: protectedProcedure
      .input(z.object({ currentPassword: z.string().min(1).max(200), newPassword: z.string().max(200) }))
      .mutation(async ({ ctx, input }) => {
        limited("login", ctx.req);
        if (!verifyPassword(input.currentPassword, ctx.coach.passwordHash)) {
          throw new TRPCError({ code: "UNAUTHORIZED", message: "Your current password is not correct." });
        }
        if (input.newPassword.length < MIN_PASSWORD_LENGTH) {
          throw new TRPCError({ code: "BAD_REQUEST", message: `Choose a new password of at least ${MIN_PASSWORD_LENGTH} characters.` });
        }
        if (input.newPassword === input.currentPassword) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Choose a password different from your current one." });
        }
        const cutoff = sessionCutoff();
        await db.endCoachSessions(ctx.coach.id, cutoff, hashPassword(input.newPassword));
        recordActivity(ctx.req, "password_changed", ctx.coach.id);
        ctx.res.cookie(SESSION_COOKIE, createSessionToken(ctx.coach, cutoff.getTime()), getSessionCookieOptions(ctx.req));
        return { changed: true } as const;
      }),

    /** Signs this coach out everywhere, including this browser. */
    logoutEverywhere: protectedProcedure.mutation(async ({ ctx }) => {
      await db.endCoachSessions(ctx.coach.id, sessionCutoff());
      recordActivity(ctx.req, "logout_everywhere", ctx.coach.id);
      ctx.res.clearCookie(SESSION_COOKIE, { ...getSessionCookieOptions(ctx.req), maxAge: -1 });
      return { loggedOut: true } as const;
    }),

    /**
     * Permanently deletes the logged-in coach and everything of theirs: all
     * clients and their data, photos and feedback. Needs the password and the
     * word DELETE.
     */
    delete: protectedProcedure
      .input(z.object({ password: z.string().min(1).max(200), confirmText: z.string().max(20) }))
      .mutation(async ({ ctx, input }) => {
        limited("login", ctx.req);
        if (input.confirmText.trim() !== "DELETE") {
          throw new TRPCError({ code: "BAD_REQUEST", message: 'Type DELETE in capitals to confirm.' });
        }
        if (!verifyPassword(input.password, ctx.coach.passwordHash)) {
          throw new TRPCError({ code: "UNAUTHORIZED", message: "That password is not correct." });
        }
        const result = await db.deleteCoachCompletely(ctx.coach.id);
        recordActivity(ctx.req, "account_deleted", ctx.coach.id, `${result.clients} clients`);
        await processPhotoDeletions().catch(() => undefined);
        ctx.res.clearCookie(SESSION_COOKIE, { ...getSessionCookieOptions(ctx.req), maxAge: -1 });
        return { deleted: true, clients: result.clients } as const;
      }),
  }),

  /** The public landing page's "Request beta access" form. */
  access: router({
    request: publicProcedure
      .input(
        z.object({
          name: z.string().trim().min(2, "Please enter your name.").max(160),
          email: z.string().trim().email("Please enter a valid email address.").max(320),
          whatsappNumber: z
            .string()
            .max(40)
            .optional()
            .transform((value, ctx) => {
              if (!value?.trim()) return null;
              const parsed = parseWhatsAppNumber(value);
              if (!parsed.ok) {
                ctx.addIssue({ code: "custom", message: parsed.message });
                return z.NEVER;
              }
              return parsed.number;
            }),
          coachingType: z.enum(COACHING_TYPES),
          clientCount: z.enum(CLIENT_COUNTS),
          consent: z.literal(true, { error: "Please tick the box so we may contact you." }),
          /** Hidden field people never see; bots that fill it are thanked and ignored. */
          website: z.string().max(200).optional(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        limited("accessRequest", ctx.req);
        if (input.website?.trim()) return { received: true } as const;
        await db.saveAccessRequest({
          name: input.name,
          email: input.email,
          whatsappNumber: input.whatsappNumber,
          coachingType: input.coachingType,
          clientCount: input.clientCount,
        });
        // No personal details in the alert: the founder reads them in the admin area.
        void sendAlert("access-request", "New beta access request. See Admin → Access requests.");
        noteEvent("accessRequest");
        // The same answer whether the email was new or asked before.
        return { received: true } as const;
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
        limited("feedback", null, ctx.coach.id);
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
        .mutation(async ({ ctx, input }) => {
          const invite = await db.createBetaInvite({
            code: makeInviteCode(),
            label: input.label,
            maxUses: input.maxUses,
            expiresAt: input.expiresAt ? new Date(input.expiresAt) : null,
          });
          recordActivity(ctx.req, "admin_invite_created", ctx.coach.id, `invite #${invite.id}`);
          return invite;
        }),
      revoke: adminProcedure
        .input(z.object({ code: z.string().min(8).max(64) }))
        .mutation(async ({ ctx, input }) => {
          const revoked = await db.revokeBetaInvite(input.code);
          if (revoked) recordActivity(ctx.req, "admin_invite_revoked", ctx.coach.id);
          return { revoked };
        }),
    }),
    feedback: adminProcedure.query(() => db.listFeedback()),

    /** Security log: logins, failed logins, important changes and founder actions (last 90 days). */
    activityLog: adminProcedure
      .input(z.object({ filter: z.enum(Object.keys(ACTIVITY_FILTERS) as [keyof typeof ACTIVITY_FILTERS, ...Array<keyof typeof ACTIVITY_FILTERS>]).default("all") }))
      .query(({ input }) => db.listActivity({ events: ACTIVITY_FILTERS[input.filter].events, limit: 300 })),

    /** Coaches who asked for access on the landing page. "Invite" makes a single-use code for them. */
    accessRequests: router({
      list: adminProcedure.query(() => db.listAccessRequests()),
      invite: adminProcedure.input(z.object({ id: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
        const request = await db.getAccessRequest(input.id);
        if (!request) throw new TRPCError({ code: "NOT_FOUND", message: "That request no longer exists." });
        if (request.status === "invited" && request.inviteCode) return { code: request.inviteCode, created: false };
        // Only the email that asked can use it, so a forwarded invite doesn't let a stranger in.
        const invite = await db.createBetaInvite({ code: makeInviteCode(), label: request.name.slice(0, 160), email: request.email, maxUses: 1 });
        await db.setAccessRequestStatus(request.id, "invited", invite.code);
        recordActivity(ctx.req, "admin_request_invited", ctx.coach.id, `request #${request.id}`);
        return { code: invite.code, created: true };
      }),
      dismiss: adminProcedure
        .input(z.object({ id: z.number().int().positive() }))
        .mutation(async ({ input }) => ({ dismissed: await db.setAccessRequestStatus(input.id, "dismissed") })),
      delete: adminProcedure
        .input(z.object({ id: z.number().int().positive() }))
        .mutation(async ({ input }) => ({ deleted: await db.deleteAccessRequest(input.id) })),
    }),

    /** Beta activity: who's active, slowing down or not started, and their pricing-survey answer. */
    activity: adminProcedure.query(() => db.coachActivity()),

    /**
     * Daily AI requests and tokens for the last 30 days, with a cost estimate
     * at paid-tier list prices (free-tier use costs nothing). Prices can be set
     * with AI_PRICE_INPUT_PER_MILLION / AI_PRICE_OUTPUT_PER_MILLION.
     */
    aiUsage: adminProcedure.query(async () => {
      const inputPrice = Number(process.env.AI_PRICE_INPUT_PER_MILLION) || 0.5;
      const outputPrice = Number(process.env.AI_PRICE_OUTPUT_PER_MILLION) || 3;
      const rows = await db.listAiUsage(30);
      return {
        model: process.env.COACHOS_MODEL || "gemini-3-flash-preview",
        keyConfigured: Boolean(process.env.GEMINI_API_KEY),
        inputPricePerMillion: inputPrice,
        outputPricePerMillion: outputPrice,
        rows: rows.map(row => ({
          day: row.day,
          kind: row.kind,
          calls: row.calls,
          failures: row.failures,
          inputTokens: row.inputTokens,
          outputTokens: row.outputTokens,
          estimatedUsd: (row.inputTokens * inputPrice + row.outputTokens * outputPrice) / 1_000_000,
        })),
      };
    }),

    /**
     * Helps the founder set TRUST_PROXY after deploying: if the address shown
     * matches their real public address, rate limits see real visitors.
     */
    connectionCheck: adminProcedure.query(({ ctx }) => {
      const forwarded = ctx.req.headers["x-forwarded-for"];
      const hops = typeof forwarded === "string" && forwarded.trim() ? forwarded.split(",").length : 0;
      return {
        addressSeen: requestIp(ctx.req),
        forwardedHops: hops,
        trustProxy: process.env.TRUST_PROXY?.trim() || "(empty)",
      };
    }),

    coaches: router({
      list: adminProcedure.query(() => db.listCoachesForAdmin()),

      /**
       * Founder-only reset: sets a random temporary password, signs the coach
       * out everywhere and returns the password once so the founder can pass it
       * on. Only its hash is stored; it is never logged.
       */
      /**
       * Founder-only: permanently deletes another coach's account with all
       * their clients and data (for removing test accounts). The founder must
       * type that coach's email. Their own account is deleted from Account.
       */
      delete: adminProcedure
        .input(z.object({ coachId: z.number().int().positive(), confirmEmail: z.string().max(320) }))
        .mutation(async ({ ctx, input }) => {
          const target = await db.getCoachById(input.coachId);
          if (!target) throw new TRPCError({ code: "NOT_FOUND", message: "That coach account doesn't exist." });
          if (target.id === ctx.coach.id) {
            throw new TRPCError({ code: "BAD_REQUEST", message: "Use Account settings to delete your own account." });
          }
          if (input.confirmEmail.trim().toLowerCase() !== target.email.toLowerCase()) {
            throw new TRPCError({ code: "BAD_REQUEST", message: `Type ${target.email} exactly to confirm.` });
          }
          const result = await db.deleteCoachCompletely(target.id);
          await processPhotoDeletions().catch(() => undefined); // retried later if storage is unavailable
          recordActivity(ctx.req, "admin_coach_deleted", ctx.coach.id, `coach #${target.id} (${result.clients} clients)`);
          console.info("[Admin] Coach account deleted", JSON.stringify({ by: ctx.coach.id, coachId: target.id, clients: result.clients }));
          return { deleted: true, clients: result.clients } as const;
        }),

      resetPassword: adminProcedure
        .input(z.object({ coachId: z.number().int().positive() }))
        .mutation(async ({ ctx, input }) => {
          const target = await db.getCoachById(input.coachId);
          if (!target || target.isDemo) throw new TRPCError({ code: "NOT_FOUND", message: "That coach account doesn't exist." });
          if (target.id === ctx.coach.id) {
            throw new TRPCError({ code: "BAD_REQUEST", message: "Use Account settings → Change password for your own account." });
          }
          const temporaryPassword = makeTemporaryPassword();
          await db.endCoachSessions(target.id, sessionCutoff(), hashPassword(temporaryPassword));
          recordActivity(ctx.req, "admin_password_reset", ctx.coach.id, `coach #${target.id}`);
          console.info("[Admin] Password reset", JSON.stringify({ by: ctx.coach.id, coachId: target.id }));
          return { temporaryPassword, email: target.email };
        }),
    }),
  }),

  clients: router({
    list: protectedProcedure.query(({ ctx }) => db.listClients(ctx.coach.id)),

    create: protectedProcedure
      .input(clientInputSchema)
      .mutation(async ({ ctx, input }) => {
        if ((await db.countClients(ctx.coach.id, { realOnly: true })) >= MAX_CLIENTS_PER_COACH) {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: `You've reached ${MAX_CLIENTS_PER_COACH} clients, the most during the beta. Delete clients you no longer coach, or email ${SUPPORT_EMAIL} for more.`,
          });
        }
        return { id: await db.createClient(ctx.coach.id, input) };
      }),

    update: protectedProcedure
      .input(z.object({ clientId: z.number().int().positive(), data: clientInputSchema }))
      .mutation(async ({ ctx, input }) => {
        const client = await db.getClientRow(ctx.coach.id, input.clientId);
        if (!client) throw new TRPCError({ code: "NOT_FOUND", message: "That client is not on your roster." });
        await db.updateClient(ctx.coach.id, input.clientId, input.data);
        return { success: true } as const;
      }),

    startFresh: protectedProcedure.mutation(async ({ ctx }) => {
      const removed = await db.deleteSampleClients(ctx.coach.id);
      await processPhotoDeletions().catch(() => undefined); // retried later if storage is unavailable
      return { removed };
    }),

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

    /**
     * Permanently deletes a client with their check-ins, programs, notes,
     * training logs and photos. The coach must type the client's name.
     */
    delete: protectedProcedure
      .input(z.object({ clientId: z.number().int().positive(), confirmName: z.string().max(160) }))
      .mutation(async ({ ctx, input }) => {
        const client = await db.getClientRow(ctx.coach.id, input.clientId);
        if (!client) throw new TRPCError({ code: "NOT_FOUND", message: "That client is not on your roster." });
        if (input.confirmName.trim().toLowerCase() !== client.name.trim().toLowerCase()) {
          throw new TRPCError({ code: "BAD_REQUEST", message: `Type "${client.name}" exactly to confirm.` });
        }
        await db.deleteClientCompletely(ctx.coach.id, input.clientId);
        recordActivity(ctx.req, "client_deleted", ctx.coach.id, `client #${input.clientId}`);
        await processPhotoDeletions().catch(() => undefined); // retried automatically if storage is unavailable
        return { deleted: true } as const;
      }),

    /**
     * A supportive WhatsApp nudge for a client showing early drop-off signs.
     * Nothing is stored. When they've gone quiet, the page adds their check-in
     * link (addCheckInLink). Counts towards the daily check-in AI allowance.
     */
    suggestNudge: protectedProcedure
      .input(z.object({ clientId: z.number().int().positive(), tone: z.enum(REPLY_TONES).default("friendly") }))
      .mutation(async ({ ctx, input }) => {
        const client = await db.getClientDetail(ctx.coach.id, input.clientId);
        if (!client) throw new TRPCError({ code: "NOT_FOUND", message: "That client is not on your roster." });
        await aiAllowance(ctx.coach.id, "summary");
        const addCheckInLink = client.awaitingFirstCheckIn || client.dropOffSignals.some(signal => signal.key === "quiet" || signal.key === "never_started");
        try {
          const message = await draftDropOffNudge({
            clientFirstName: db.firstName(client.name),
            goal: client.goal,
            sessionsPlanned: client.daysPerWeek,
            signals: client.dropOffSignals.map(signal => signal.label),
            latestAnswers: client.checkIns[0]?.answers ?? null,
            linkFollows: addCheckInLink,
            tone: input.tone,
          });
          return { message, addCheckInLink };
        } catch (error) {
          if (error instanceof AiUnavailableError) {
            throw new TRPCError({ code: "BAD_GATEWAY", message: "The AI couldn't write a message right now. Please try again in a minute.", cause: error });
          }
          throw error;
        }
      }),

    /** Coaches can remove any self-logged entry of their own clients, whatever its age. */
    deleteLog: protectedProcedure
      .input(z.object({ kind: z.enum(["bodyweight", "lift"]), id: z.number().int().positive() }))
      .mutation(async ({ ctx, input }) => {
        if (!(await db.deleteLogAsCoach(ctx.coach.id, input.kind, input.id))) {
          throw new TRPCError({ code: "NOT_FOUND", message: "That entry is not on your roster." });
        }
        return { deleted: true } as const;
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
          title: z.string().min(1).max(PROGRAM_LIMITS.title),
          summary: z.string().max(PROGRAM_LIMITS.summary).default(""),
          coachNotes: z.string().max(PROGRAM_LIMITS.coachNotes).default(""),
          days: z.array(daySchema).min(1).max(PROGRAM_LIMITS.days),
          status: z.enum(["draft", "assigned"]),
        })
      )
      .mutation(async ({ ctx, input }) => {
        const client = await db.getClientRow(ctx.coach.id, input.clientId);
        if (!client) {
          throw new TRPCError({ code: "NOT_FOUND", message: "That client is not on your roster." });
        }
        limited("programSave", null, ctx.coach.id);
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

    /** A new read-only link for an assigned program (e.g. after revoking the old one). */
    newShareLink: protectedProcedure
      .input(z.object({ programId: z.number().int().positive() }))
      .mutation(async ({ ctx, input }) => {
        const token = await db.createProgramShare(ctx.coach.id, input.programId);
        if (!token) throw new TRPCError({ code: "NOT_FOUND", message: "That assigned program is not on your roster." });
        return { shareToken: token };
      }),
  }),

  ai: router({
    generateProgram: protectedProcedure
      .input(programInputSchema)
      .mutation(async ({ ctx, input }) => {
        const client = await db.getClientRow(ctx.coach.id, input.clientId);
        if (!client) {
          throw new TRPCError({ code: "NOT_FOUND", message: "That client is not on your roster." });
        }
        await aiAllowance(ctx.coach.id, "program");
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
            // The technical reason is in the server log; the coach gets a next step.
            throw new TRPCError({
              code: "BAD_GATEWAY",
              message: "The AI couldn't write a draft right now. Please try again in a minute.",
              cause: error,
            });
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
        const checkIn = await db.getCheckInById(ctx.coach.id, input.checkInId);
        if (!checkIn) {
          throw new TRPCError({ code: "NOT_FOUND", message: "That check-in is not on your roster." });
        }
        const client = await db.getClientRow(ctx.coach.id, checkIn.clientId);
        if (!client) {
          throw new TRPCError({ code: "NOT_FOUND", message: "That client is not on your roster." });
        }
        await aiAllowance(ctx.coach.id, "summary");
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
            throw new TRPCError({
              code: "BAD_GATEWAY",
              message: "The AI couldn't summarise this check-in right now. The answers are safe; please try again in a minute.",
              cause: error,
            });
          }
          throw error;
        }
      }),

    /**
     * A ready-to-send reply to one of the coach's own check-ins, in the tone
     * they pick. Nothing is stored: the coach edits, copies or sends it to
     * WhatsApp. Counts towards the daily AI allowance for check-ins.
     */
    suggestReply: protectedProcedure
      .input(z.object({ checkInId: z.number().int().positive(), tone: z.enum(REPLY_TONES).default("friendly") }))
      .mutation(async ({ ctx, input }) => {
        const checkIn = await db.getCheckInById(ctx.coach.id, input.checkInId);
        if (!checkIn) throw new TRPCError({ code: "NOT_FOUND", message: "That check-in is not on your roster." });
        const client = await db.getClientRow(ctx.coach.id, checkIn.clientId);
        if (!client) throw new TRPCError({ code: "NOT_FOUND", message: "That client is not on your roster." });
        await aiAllowance(ctx.coach.id, "summary");
        try {
          const reply = await draftCheckInReply({
            clientFirstName: db.firstName(client.name),
            goal: client.goal,
            sessionsPlanned: client.daysPerWeek,
            answers: checkIn.answers,
            flagReason: checkIn.flagReason === SUMMARY_PENDING_REASON ? "" : checkIn.flagReason,
            tone: input.tone,
          });
          return { reply };
        } catch (error) {
          if (error instanceof AiUnavailableError) {
            throw new TRPCError({
              code: "BAD_GATEWAY",
              message: "The AI couldn't write a reply right now. Please try again in a minute.",
              cause: error,
            });
          }
          throw error;
        }
      }),

    /** Public: the shareable client-facing form reads only the client's name. */
    form: publicProcedure
      .input(z.object({ token: z.string().min(8).max(64) }))
      .query(async ({ ctx, input }) => {
        stopLinkGuessing(ctx.req);
        limited("publicForm", ctx.req, input.token);
        const client = await clientByLink(ctx.req, input.token);
        if (!client) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "This check-in link is no longer active. Ask your coach for a new one.",
          });
        }
        return {
          clientName: db.firstName(client.name),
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
        // Per link, not per address: switching IP doesn't buy more submissions.
        stopLinkGuessing(ctx.req);
        limited("publicSubmit", null, input.token);
        if (input.website) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Please complete the form normally." });
        }
        const client = await clientByLink(ctx.req, input.token);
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
        // A double tap, refresh or retried send of the same answers isn't a new check-in.
        if (await db.findRecentDuplicateCheckIn(client.id, answers, DUPLICATE_WINDOW_MS)) {
          return { saved: true, streakWeeks: await db.checkInStreak(client.id).catch(() => 0) } as const;
        }
        // Save the client's answers first, so an AI outage can never lose a
        // submission. It stays "summary pending" (and flagged) until the
        // background summary succeeds or the coach retries it.
        const checkInId = await db.createCheckIn({
          clientId: client.id,
          answers,
          summary: "",
          flag: "attention",
          // The fixed rules work without the AI, so the coach sees why it's flagged even while pending.
          flagReason: ruleFlagReasons(answers, client.daysPerWeek).join(" · ") || SUMMARY_PENDING_REASON,
          source: "form",
        });
        // The client gets their answer now; the summary (counted towards the
        // client's coach) is written in the background.
        void summarizeSavedCheckIn(checkInId, client, answers);
        // For the thank-you screen ("That's 4 weeks in a row"); never worth failing a saved check-in over.
        return { saved: true, streakWeeks: await db.checkInStreak(client.id).catch(() => 0) } as const;
      }),
  }),

  /**
   * Public client self-logging behind the same private token as the check-in
   * form, so "Revoke old link" turns both off. A link only ever reaches its own
   * client's entries, and clients may change entries for 24 hours.
   */
  clientLogs: router({
    view: publicProcedure.input(tokenInput).query(async ({ ctx, input }) => {
      stopLinkGuessing(ctx.req);
      limited("publicLogRead", ctx.req, input.token);
      const client = await clientForLogLink(ctx, input.token);
      const [logs, programExercises, coachName, photoCount, progress] = await Promise.all([
        db.listClientLogs(client.id, shiftIsoDays(todayIso(), -CLIENT_HISTORY_DAYS)),
        db.getAssignedProgramExercises(client.id),
        db.getCoachName(client.coachId),
        photosEnabled() ? db.countActivePhotos(client.id) : Promise.resolve(0),
        db.getClientProgress(client.id),
      ]);
      const suggestions = uniqueExercises([
        client.focusLift,
        ...programExercises,
        ...logs.lifts.map(lift => lift.exercise),
      ]);
      return {
        firstName: client.name.trim().split(/\s+/)[0] || "there",
        coachName,
        today: todayIso(),
        suggestions,
        bodyweights: logs.bodyweights,
        lifts: logs.lifts,
        /** Their own streak, bests and bodyweight trend: something to be proud of. */
        progress,
        /** Clients only ever see how many photos they've sent, never the photos. */
        photos: { enabled: photosEnabled(), count: photoCount, max: MAX_PHOTOS_PER_CLIENT },
      };
    }),

    logBodyweight: publicProcedure
      .input(tokenInput.extend({ entry: z.unknown() }))
      .mutation(async ({ ctx, input }) => {
        stopLinkGuessing(ctx.req);
        limited("publicLogWrite", ctx.req, input.token);
        const entry = parseEntry(bodyweightInputSchema, input.entry);
        const client = await clientForLogLink(ctx, input.token);
        await enforceDailyLogCap(client.id);
        await db.upsertBodyweight(client.id, entry);
        return { saved: true } as const;
      }),

    logLift: publicProcedure
      .input(tokenInput.extend({ entry: z.unknown() }))
      .mutation(async ({ ctx, input }) => {
        stopLinkGuessing(ctx.req);
        limited("publicLogWrite", ctx.req, input.token);
        const entry = parseEntry(liftInputSchema, input.entry);
        const client = await clientForLogLink(ctx, input.token);
        await enforceDailyLogCap(client.id);
        return { id: await db.addLift(client.id, entry) };
      }),

    updateLift: publicProcedure
      .input(tokenInput.extend({ id: z.number().int().positive(), entry: z.unknown() }))
      .mutation(async ({ ctx, input }) => {
        stopLinkGuessing(ctx.req);
        limited("publicLogWrite", ctx.req, input.token);
        const entry = parseEntry(liftInputSchema, input.entry);
        const client = await clientForLogLink(ctx, input.token);
        if (!(await db.updateClientLift(client.id, input.id, entry))) throw entryLocked();
        return { saved: true } as const;
      }),

    deleteEntry: publicProcedure
      .input(tokenInput.extend({ kind: z.enum(["bodyweight", "lift"]), id: z.number().int().positive() }))
      .mutation(async ({ ctx, input }) => {
        stopLinkGuessing(ctx.req);
        limited("publicLogWrite", ctx.req, input.token);
        const client = await clientForLogLink(ctx, input.token);
        if (!(await db.deleteClientLog(client.id, input.kind, input.id))) throw entryLocked();
        return { deleted: true } as const;
      }),
  }),

  /** Coach-only progress photos. Clients upload through POST /api/photos/upload. */
  photos: router({
    list: protectedProcedure
      .input(z.object({ clientId: z.number().int().positive() }))
      .query(async ({ ctx, input }) => {
        if (!(await db.getClientRow(ctx.coach.id, input.clientId))) {
          throw new TRPCError({ code: "NOT_FOUND", message: "That client is not on your roster." });
        }
        return {
          enabled: photosEnabled(),
          maxPerClient: MAX_PHOTOS_PER_CLIENT,
          photos: await listPhotosWithLinks(ctx.coach.id, input.clientId),
        };
      }),

    delete: protectedProcedure
      .input(z.object({ photoId: z.number().int().positive() }))
      .mutation(async ({ ctx, input }) => {
        if (!(await db.requestPhotoDeletion(ctx.coach.id, input.photoId))) {
          throw new TRPCError({ code: "NOT_FOUND", message: "That photo is not on your roster." });
        }
        // Hidden at once; files are removed now, or on the next retry if storage is unreachable.
        await processPhotoDeletions().catch(() => undefined);
        return { deleted: true } as const;
      }),
  }),

  /** "Would you pay?": asked once, after a coach has had time to get value. Answers land in feedback. */
  survey: router({
    status: protectedProcedure.query(async ({ ctx }) => {
      const daysSinceJoining = (Date.now() - new Date(ctx.coach.createdAt).getTime()) / (24 * 60 * 60 * 1000);
      const show =
        !ctx.coach.isAdmin &&
        daysSinceJoining >= PRICING_SURVEY_AFTER_DAYS &&
        !(await db.hasAnsweredSurvey(ctx.coach.id, PRICING_SURVEY_PAGE));
      return { show, price: PRICING_SURVEY_PRICE };
    }),

    submit: protectedProcedure
      .input(
        z.object({
          disappointment: z.enum(DISAPPOINTMENT),
          wouldPay: z.enum(WOULD_PAY),
          whatWouldMakeItYes: z.string().max(1000).default(""),
        })
      )
      .mutation(async ({ ctx, input }) => {
        limited("feedback", null, ctx.coach.id);
        // A second tap or another device doesn't add a second answer.
        if (await db.hasAnsweredSurvey(ctx.coach.id, PRICING_SURVEY_PAGE)) return { saved: true } as const;
        await db.createFeedback({
          coachId: ctx.coach.id,
          page: PRICING_SURVEY_PAGE,
          message: formatSurveyMessage(input),
          rating: null,
          device: "pricing survey",
        });
        return { saved: true } as const;
      }),
  }),

  stats: router({
    /** "Your week with CoachOS" on the dashboard: the last 7 days, real clients only. */
    weekly: protectedProcedure.query(({ ctx }) => db.weeklyValue(ctx.coach.id)),
  }),

  publicPrograms: router({
    get: publicProcedure
      .input(z.object({ token: z.string().min(16).max(64) }))
      .query(async ({ ctx, input }) => {
        stopLinkGuessing(ctx.req);
        limited("publicProgram", ctx.req, input.token);
        const program = await byLink(ctx.req, () => db.getPublicProgram(input.token));
        if (!program) {
          throw new TRPCError({ code: "NOT_FOUND", message: "This program link is no longer active." });
        }
        return program;
      }),
  }),
});

export type AppRouter = typeof appRouter;

export const UNAUTHED = UNAUTHED_ERR_MSG;
