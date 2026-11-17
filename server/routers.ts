import { randomBytes } from "node:crypto";
import { BETA_SIGNUP_CONSENT_VERSION, SESSION_COOKIE, UNAUTHED_ERR_MSG, MIN_PASSWORD_LENGTH } from "@shared/const";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { getSessionCookieOptions } from "./_core/cookies";
import {
  createSessionToken,
  hashPassword,
  readSessionToken,
  sessionCutoff,
  verifyPassword,
  verifySessionToken,
} from "./_core/auth";
import { SESSION_UNAVAILABLE_MSG, adminProcedure, protectedProcedure, publicProcedure, router } from "./_core/trpc";
import { AiUnavailableError, FIRST_NAME_PLACEHOLDER, draftAttentionMessage, generateProgramDraft, summarizeCheckIn } from "./ai";
import { ENV } from "./_core/env";
import { ensureDemoCoach } from "./seed";
import * as db from "./db";
import type { CheckInAnswers, ProgramDay } from "@shared/coach";
import { SUMMARY_PENDING_REASON } from "@shared/coach";
import { enforceLimit, requestIp } from "./limits";
import { LogoRejectedError, MAX_LOGO_UPLOAD_BYTES, cleanLogo, logoDataUrl } from "./coachLogo";
import { RESET_TOKEN_TTL_MS, emailResetConfigured, hashResetToken, newResetToken, resetLinkBase, sendResetEmail } from "./passwordReset";
import { AiLimitError, reserveAiRequest, type AiKind } from "./aiBudget";
import { summarizeSavedCheckIn } from "./checkInSummaries";
import { ruleFlagReasons } from "./checkInRules";
import { MAX_IMPORT_ROWS, normalizePhone, validateClientRow } from "@shared/clientData";
import { MAX_HINT, MAX_LABEL, MAX_QUESTIONS, MAX_TEXT_ANSWER, readSubmission, validateQuestions, type CheckInQuestion } from "@shared/checkInForm";
import {
  CHECK_IN_LINK_PLACEHOLDER,
  LOG_LINK_PLACEHOLDER,
  buildAttentionItem,
  buildWeeklyQueue,
  clientSignals,
  weekStartIso,
} from "./attention";

/** Identical answers from the same client within this long count as one check-in. */
const DUPLICATE_WINDOW_MS = 30 * 60 * 1000;
import { MAX_PHOTOS_PER_CLIENT, photosEnabled } from "./photos";
import { listPhotosWithLinks, processPhotoDeletions } from "./photoService";
import {
  CLIENT_HISTORY_DAYS,
  MAX_ENTRIES_PER_CLIENT_PER_DAY,
  bodyweightInputSchema,
  liftInputSchema,
  logDate,
  sameExercise,
  shiftIsoDays,
  todayIso,
} from "./logs";

/**
 * A client's answers keyed by question id (the standard five keep their old
 * keys, so a form opened before the coach edited it still sends correctly).
 * Checked against the coach's current form by readSubmission.
 */
const checkInAnswersSchema = z
  .record(z.string().max(40), z.union([z.number(), z.string().max(MAX_TEXT_ANSWER), z.boolean(), z.null()]))
  .refine(value => Object.keys(value).length <= 20, "Too many answers.");

const questionSchema = z.object({
  id: z.string().max(40),
  type: z.enum(["scale", "number", "text", "yesno"]),
  label: z.string().max(MAX_LABEL + 20),
  hint: z.string().max(MAX_HINT + 20).default(""),
  required: z.boolean().default(false),
  role: z.enum(["energy", "sessionsCompleted", "sleep", "pain", "helpRequest"]).nullable().default(null),
  lowLabel: z.string().max(40).optional(),
  highLabel: z.string().max(40).optional(),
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

/** Optional phone: international form, normalised ("+44 7700-900123" -> "+447700900123"), or null. */
const phoneSchema = z
  .string()
  .max(40)
  .optional()
  .default("")
  .transform((value, ctx) => {
    const result = normalizePhone(value);
    if (!result.ok) {
      ctx.addIssue({ code: "custom", message: result.error });
      return z.NEVER;
    }
    return result.value;
  });

const clientInputSchema = z.object({
  name: z.string().min(2).max(160),
  // Contact details are optional: never required to add or edit a client.
  email: z.union([z.literal(""), z.string().trim().email().max(320)]).optional().default(""),
  phone: phoneSchema,
  goal: z.string().min(2).max(160),
  experienceLevel: z.string().min(2).max(40),
  daysPerWeek: z.number().int().min(1).max(7),
  equipment: z.string().min(1).max(255),
  injuriesNotes: z.string().max(1000),
  /** The exercise whose logged weights feed the progress chart. */
  focusLift: z.string().trim().min(2).max(80).optional(),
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
  try {
    await reserveAiRequest(coachId, kind);
  } catch (error) {
    if (error instanceof AiLimitError) throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: error.message });
    throw error;
  }
}

/**
 * Sends a reset link if the email belongs to a coach. Runs after the request
 * has been answered, so the reply and its timing never reveal whether the
 * account exists; nothing here ever reaches the person asking.
 */
async function issuePasswordReset(email: string, linkBase: string | null): Promise<void> {
  try {
    // At most a few emails per address per hour; extra requests are dropped silently.
    enforceLimit("passwordResetEmail", email);
  } catch {
    return;
  }
  const coach = await db.getCoachByEmail(email);
  if (!coach || coach.isDemo || !linkBase) return;
  const { token, tokenHash } = newResetToken();
  await db.createPasswordReset(coach.id, tokenHash, new Date(Date.now() + RESET_TOKEN_TTL_MS));
  await sendResetEmail(coach.email, `${linkBase}/reset-password/${token}`);
}

const templateNameSchema = z.string().trim().min(1, "Give the template a name.").max(120, "Template names can be up to 120 characters.");

const tokenInput = z.object({ token: z.string().min(8).max(64) });

/** The client behind a logging link, refusing revoked links and other coaches' sessions. */
async function clientForLogLink(ctx: { coach: { id: number } | null }, token: string) {
  const client = await db.getClientByToken(token);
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

/** 16 characters without look-alikes (no 0/O, 1/l/I), easy to read out or type. */
function makeTemporaryPassword(): string {
  const alphabet = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = randomBytes(16);
  return Array.from(bytes, byte => alphabet[byte % alphabet.length]).join("");
}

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
        // Check the email first so an existing account never uses up an invite.
        const existing = await db.getCoachByEmail(input.email);
        if (existing) {
          throw new TRPCError({
            code: "CONFLICT",
            message: "An account already exists for that email. Log in instead.",
          });
        }
        const invite = await db.consumeBetaInvite(input.inviteCode);
        if (!invite) {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "This invite code is invalid, expired, revoked, or already used.",
          });
        }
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
        // Also per account, so guesses spread over many addresses still run out.
        limited("loginAccount", null, input.email.trim().toLowerCase());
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

    /** Whether "Forgot password?" by email is switched on (Resend settings present). */
    emailResetAvailable: publicProcedure.query(() => ({ available: emailResetConfigured() })),

    /** Always the same answer, whether or not the email has an account. */
    requestPasswordReset: publicProcedure
      .input(z.object({ email: z.string().trim().email().max(320) }))
      .mutation(({ ctx, input }) => {
        if (!emailResetConfigured()) {
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Password reset by email isn't switched on. Please contact support." });
        }
        limited("passwordResetRequest", ctx.req);
        const email = input.email.toLowerCase();
        const linkBase = resetLinkBase(ctx.req);
        void issuePasswordReset(email, linkBase).catch(error =>
          console.error("[Auth] Password reset not issued", JSON.stringify({ error: error instanceof Error ? error.message : String(error) }))
        );
        return { sent: true } as const;
      }),

    /** Sets a new password with a reset link: works once, within 30 minutes, then signs out every device. */
    resetPassword: publicProcedure
      .input(z.object({ token: z.string().min(20).max(100), password: z.string().max(200) }))
      .mutation(async ({ ctx, input }) => {
        limited("passwordResetSubmit", ctx.req);
        if (input.password.length < MIN_PASSWORD_LENGTH) {
          throw new TRPCError({ code: "BAD_REQUEST", message: `Choose a password of at least ${MIN_PASSWORD_LENGTH} characters.` });
        }
        const coachId = await db.consumePasswordReset(hashResetToken(input.token));
        if (coachId === null) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "This reset link has expired or has already been used. Ask for a new one." });
        }
        await db.endCoachSessions(coachId, sessionCutoff(), hashPassword(input.password));
        console.info("[Auth] Password reset by email", JSON.stringify({ coachId }));
        return { reset: true } as const;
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
        ctx.res.cookie(SESSION_COOKIE, createSessionToken(ctx.coach, cutoff.getTime()), getSessionCookieOptions(ctx.req));
        return { changed: true } as const;
      }),

    /** The coach's logo for client pages, as a data URL (null when none). */
    logo: protectedProcedure.query(async ({ ctx }) => ({ logo: logoDataUrl(await db.getCoachLogo(ctx.coach.id)) })),

    /** Uploads a logo (base64 of a PNG, JPEG or WebP up to 500 KB); it is re-saved as a small WebP. */
    uploadLogo: protectedProcedure
      .input(z.object({ dataBase64: z.string().min(1).max(Math.ceil((MAX_LOGO_UPLOAD_BYTES * 4) / 3) + 8) }))
      .mutation(async ({ ctx, input }) => {
        limited("logoUpload", null, ctx.coach.id);
        try {
          const { image } = await cleanLogo(Buffer.from(input.dataBase64, "base64"));
          await db.saveCoachLogo(ctx.coach.id, image);
          return { logo: logoDataUrl(image) };
        } catch (error) {
          if (error instanceof LogoRejectedError) throw new TRPCError({ code: "BAD_REQUEST", message: error.message });
          throw error;
        }
      }),

    removeLogo: protectedProcedure.mutation(async ({ ctx }) => {
      await db.deleteCoachLogo(ctx.coach.id);
      return { logo: null };
    }),

    /** Signs this coach out everywhere, including this browser. */
    logoutEverywhere: protectedProcedure.mutation(async ({ ctx }) => {
      await db.endCoachSessions(ctx.coach.id, sessionCutoff());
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
        await processPhotoDeletions().catch(() => undefined);
        ctx.res.clearCookie(SESSION_COOKIE, { ...getSessionCookieOptions(ctx.req), maxAge: -1 });
        return { deleted: true, clients: result.clients } as const;
      }),
  }),

  /** Landing page "Join the beta". Always the same answer, so nobody can test which emails are listed. */
  betaSignup: router({
    join: publicProcedure
      .input(
        z.object({
          email: z.string().trim().email("Please enter a valid email address.").max(320),
          name: z.string().trim().max(160).optional(),
          consent: z.literal(true),
          website: z.string().max(200).optional().default(""),
        })
      )
      .mutation(async ({ ctx, input }) => {
        limited("betaSignup", ctx.req);
        // A filled-in hidden field means a bot: answer as usual, save nothing.
        if (!input.website) {
          await db.addBetaSignup({ email: input.email, name: input.name ? input.name : null, consentVersion: BETA_SIGNUP_CONSENT_VERSION });
        }
        return { joined: true } as const;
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

    betaSignups: router({
      list: adminProcedure.query(async () =>
        (await db.listBetaSignups()).map(row => ({ id: row.id, email: row.email, name: row.name, createdAt: new Date(row.createdAt).toISOString() }))
      ),
      /** For "please remove me" requests. */
      delete: adminProcedure
        .input(z.object({ id: z.number().int().positive() }))
        .mutation(async ({ input }) => {
          if (!(await db.deleteBetaSignup(input.id))) throw new TRPCError({ code: "NOT_FOUND", message: "That sign-up was already removed." });
          return { success: true } as const;
        }),
    }),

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
          console.info("[Admin] Password reset", JSON.stringify({ by: ctx.coach.id, coachId: target.id }));
          return { temporaryPassword, email: target.email };
        }),
    }),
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

    /**
     * Adds clients from a CSV the coach previewed in the browser. Every row is
     * checked again here with the same rules; any problem rejects the whole
     * import, so a coach never ends up with half a file.
     */
    importMany: protectedProcedure
      .input(
        z.object({
          rows: z
            .array(z.partialRecord(z.enum(["name", "goal", "experienceLevel", "daysPerWeek", "email", "phone", "equipment", "injuriesNotes"]), z.string().max(2000)))
            .min(1)
            .max(MAX_IMPORT_ROWS),
        })
      )
      .mutation(async ({ ctx, input }) => {
        limited("clientImport", null, ctx.coach.id);
        const values = [];
        for (const [index, raw] of input.rows.entries()) {
          const checked = validateClientRow(raw);
          if (!checked.values) {
            throw new TRPCError({ code: "BAD_REQUEST", message: `Row ${index + 2}: ${checked.errors[0]}` });
          }
          values.push(checked.values);
        }
        return { added: await db.createClients(ctx.coach.id, values) };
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
        await processPhotoDeletions().catch(() => undefined); // retried automatically if storage is unavailable
        return { deleted: true } as const;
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

  /** The coach records results for a client who sends them another way (e.g. WhatsApp). */
  coachLogs: router({
    saveBodyweight: protectedProcedure
      .input(z.object({ clientId: z.number().int().positive(), entry: z.unknown() }))
      .mutation(async ({ ctx, input }) => {
        const entry = parseEntry(bodyweightInputSchema, input.entry);
        if (!(await db.upsertBodyweightAsCoach(ctx.coach.id, input.clientId, entry))) {
          throw new TRPCError({ code: "NOT_FOUND", message: "That client is not on your roster." });
        }
        return { success: true } as const;
      }),

    /** Adds a lift (id null) or edits one the coach entered earlier. */
    saveLift: protectedProcedure
      .input(z.object({ clientId: z.number().int().positive(), id: z.number().int().positive().nullable(), entry: z.unknown() }))
      .mutation(async ({ ctx, input }) => {
        const entry = parseEntry(liftInputSchema, input.entry);
        const id = await db.saveLiftAsCoach(ctx.coach.id, input.clientId, input.id, entry);
        if (id === null) {
          throw new TRPCError({ code: "NOT_FOUND", message: "That entry can't be edited here: it isn't one you added, or the client isn't on your roster." });
        }
        return { id };
      }),

    /** Adds a workout session (id null) or edits one the coach logged earlier. */
    saveSession: protectedProcedure
      .input(
        z.object({
          clientId: z.number().int().positive(),
          id: z.number().int().positive().nullable(),
          entry: z.object({
            performedOn: logDate,
            name: z.string().trim().min(1, "Name the session.").max(160),
            focus: z.string().trim().max(120).default(""),
            status: z.enum(["completed", "missed"]),
            programDayId: z.string().max(64).nullable().default(null),
            note: z.string().trim().max(300).optional(),
          }),
        })
      )
      .mutation(async ({ ctx, input }) => {
        const client = await db.getClientRow(ctx.coach.id, input.clientId);
        if (!client) throw new TRPCError({ code: "NOT_FOUND", message: "That client is not on your roster." });
        const { programDayId } = input.entry;
        if (programDayId && !(await db.getAssignedProgramDayIds(client.id)).includes(programDayId)) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "That program day isn't in their assigned program any more. Pick it again." });
        }
        const id = await db.saveSessionAsCoach(ctx.coach.id, client.id, input.id, {
          ...input.entry,
          programDayId: programDayId || null,
          note: input.entry.note ? input.entry.note : null,
        });
        if (id === null) throw new TRPCError({ code: "NOT_FOUND", message: "Only sessions you logged can be edited." });
        return { id };
      }),

    deleteSession: protectedProcedure
      .input(z.object({ id: z.number().int().positive() }))
      .mutation(async ({ ctx, input }) => {
        if (!(await db.deleteSessionAsCoach(ctx.coach.id, input.id))) {
          throw new TRPCError({ code: "NOT_FOUND", message: "That session is not on your roster." });
        }
        return { success: true } as const;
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

    /** A new read-only link for an assigned program (e.g. after revoking the old one). */
    newShareLink: protectedProcedure
      .input(z.object({ programId: z.number().int().positive() }))
      .mutation(async ({ ctx, input }) => {
        const token = await db.createProgramShare(ctx.coach.id, input.programId);
        if (!token) throw new TRPCError({ code: "NOT_FOUND", message: "That assigned program is not on your roster." });
        return { shareToken: token };
      }),
  }),

  /** Reusable programs: save any program as a template, start new programs from one (no AI). */
  templates: router({
    list: protectedProcedure.query(({ ctx }) => db.listProgramTemplates(ctx.coach.id)),

    /** Saves the program in the editor (or any of the coach's saved programs) as a template. */
    save: protectedProcedure
      .input(
        z.union([
          z.object({
            name: templateNameSchema,
            title: z.string().trim().min(1).max(200),
            summary: z.string().max(2000).default(""),
            coachNotes: z.string().max(2000).default(""),
            days: z.array(daySchema).min(1).max(7),
          }),
          z.object({ name: templateNameSchema, programId: z.number().int().positive() }),
        ])
      )
      .mutation(async ({ ctx, input }) => {
        if ((await db.countProgramTemplates(ctx.coach.id)) >= db.MAX_TEMPLATES_PER_COACH) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: `You can keep up to ${db.MAX_TEMPLATES_PER_COACH} templates. Delete one you no longer use first.`,
          });
        }
        let source: { title: string; summary: string; coachNotes: string; days: ProgramDay[] };
        if ("programId" in input) {
          const program = await db.getProgramForCoach(ctx.coach.id, input.programId);
          if (!program) throw new TRPCError({ code: "NOT_FOUND", message: "That program is not on your roster." });
          source = program;
        } else {
          source = { ...input, days: input.days as ProgramDay[] };
        }
        return db.createProgramTemplate(ctx.coach.id, {
          name: input.name,
          title: source.title,
          summary: source.summary,
          coachNotes: source.coachNotes,
          days: source.days,
        });
      }),

    rename: protectedProcedure
      .input(z.object({ id: z.number().int().positive(), name: templateNameSchema }))
      .mutation(async ({ ctx, input }) => {
        if (!(await db.renameProgramTemplate(ctx.coach.id, input.id, input.name))) {
          throw new TRPCError({ code: "NOT_FOUND", message: "That template doesn't exist any more." });
        }
        return { success: true } as const;
      }),

    delete: protectedProcedure
      .input(z.object({ id: z.number().int().positive() }))
      .mutation(async ({ ctx, input }) => {
        if (!(await db.deleteProgramTemplate(ctx.coach.id, input.id))) {
          throw new TRPCError({ code: "NOT_FOUND", message: "That template doesn't exist any more." });
        }
        return { success: true } as const;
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

  /** The coach's own check-in form: reorder, add or remove questions. */
  checkInForm: router({
    get: protectedProcedure.query(({ ctx }) => db.getCheckInQuestions(ctx.coach.id)),

    save: protectedProcedure
      .input(z.object({ questions: z.array(questionSchema).max(MAX_QUESTIONS + 1) }))
      .mutation(async ({ ctx, input }) => {
        const questions: CheckInQuestion[] = input.questions.map(question => ({
          ...question,
          label: question.label.trim(),
          hint: question.hint.trim(),
          lowLabel: question.type === "scale" ? question.lowLabel?.trim() || undefined : undefined,
          highLabel: question.type === "scale" ? question.highLabel?.trim() || undefined : undefined,
          // Scales and numbers always carry a value; "required" only means something for text and yes/no.
          required: question.type === "text" || question.type === "yesno" ? question.required : true,
        }));
        const errors = validateQuestions(questions);
        if (errors.length > 0) throw new TRPCError({ code: "BAD_REQUEST", message: errors[0] });
        await db.saveCheckInQuestions(ctx.coach.id, questions);
        return { success: true } as const;
      }),

    reset: protectedProcedure.mutation(async ({ ctx }) => {
      await db.resetCheckInQuestions(ctx.coach.id);
      return { success: true } as const;
    }),
  }),

  /** "This week": which clients need the coach, why, and what to do. */
  attention: router({
    week: protectedProcedure.query(async ({ ctx }) => {
      const now = new Date();
      const [roster, actions, form] = await Promise.all([
        db.getAttentionRoster(ctx.coach.id),
        db.listAttentionActions(ctx.coach.id, weekStartIso(now)),
        db.getCheckInQuestions(ctx.coach.id),
      ]);
      return buildWeeklyQueue(roster, actions, now, form.questions);
    }),

    /** Done / next week / not needed for one client this week. */
    resolve: protectedProcedure
      .input(
        z.object({
          clientId: z.number().int().positive(),
          outcome: z.enum(["done", "snoozed", "dismissed"]),
          note: z.string().trim().max(500).optional(),
          /** The newest check-in the coach was looking at (null if none), so a new one can't be skipped unseen. */
          seenCheckInId: z.number().int().positive().nullable(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        const [client] = await db.getAttentionRoster(ctx.coach.id, input.clientId);
        if (!client) throw new TRPCError({ code: "NOT_FOUND", message: "That client is not on your roster." });
        const newest = client.checkIns[0]?.id ?? null;
        if (newest !== input.seenCheckInId) {
          throw new TRPCError({
            code: "CONFLICT",
            message: `A new check-in from ${db.firstName(client.name)} just arrived. Have a look before marking them handled.`,
          });
        }
        const now = new Date();
        const id = await db.recordAttentionAction(ctx.coach.id, {
          clientId: client.id,
          weekStart: weekStartIso(now),
          outcome: input.outcome,
          note: input.note ? input.note : null,
          signals: clientSignals(client, now).map(signal => signal.title),
        });
        // Done or not needed means the coach has seen the check-ins behind it; next week leaves them unread.
        if (newest !== null && input.outcome !== "snoozed") {
          await db.markClientCheckInsRead(ctx.coach.id, client.id, newest);
        }
        return { id: id! };
      }),

    /**
     * An AI-written next step and message for one client in the queue. The
     * rule-based ones stay on screen until this returns, and whenever AI is off.
     */
    aiDraft: protectedProcedure
      .input(z.object({ clientId: z.number().int().positive() }))
      .mutation(async ({ ctx, input }) => {
        const [roster, client] = await Promise.all([
          db.getAttentionRoster(ctx.coach.id, input.clientId),
          db.getClientRow(ctx.coach.id, input.clientId),
        ]);
        if (!roster[0] || !client) throw new TRPCError({ code: "NOT_FOUND", message: "That client is not on your roster." });
        const item = buildAttentionItem(roster[0]);
        if (item.signals.length === 0) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Nothing needs this client this week, so there's nothing to draft." });
        }
        if (!ENV.geminiApiKey) {
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: "AI drafts are switched off on this server. The suggested message still works." });
        }
        await aiAllowance(ctx.coach.id, "message");
        const linkPlaceholder = [CHECK_IN_LINK_PLACEHOLDER, LOG_LINK_PLACEHOLDER].find(link => item.messageDraft.includes(link)) ?? null;
        try {
          const draft = await draftAttentionMessage({
            clientName: client.name,
            goal: client.goal,
            daysPerWeek: client.daysPerWeek,
            signals: item.signals.slice(0, 5).map(signal => ({
              title: signal.title,
              evidence: signal.evidence,
              coachOnly: ["no_program", "unread_checkin", "program_stale"].includes(signal.code),
            })),
            linkPlaceholder,
          });
          const name = db.firstName(client.name);
          return {
            nextStep: draft.nextStep.replaceAll(FIRST_NAME_PLACEHOLDER, name),
            message: draft.message.replaceAll(FIRST_NAME_PLACEHOLDER, name),
          };
        } catch (error) {
          if (error instanceof AiUnavailableError) {
            throw new TRPCError({
              code: "BAD_GATEWAY",
              message: "The AI couldn't write a draft right now. The suggested message below still works.",
              cause: error,
            });
          }
          throw error;
        }
      }),

    undo: protectedProcedure
      .input(z.object({ actionId: z.number().int().positive() }))
      .mutation(async ({ ctx, input }) => {
        if (!(await db.deleteAttentionAction(ctx.coach.id, input.actionId))) {
          throw new TRPCError({ code: "NOT_FOUND", message: "That has already been undone." });
        }
        return { success: true } as const;
      }),

    history: protectedProcedure
      .input(z.object({ clientId: z.number().int().positive() }))
      .query(({ ctx, input }) => db.listAttentionHistory(ctx.coach.id, input.clientId)),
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
        const [coachName, form, logo] = await Promise.all([db.getCoachName(client.coachId), db.getCheckInQuestions(client.coachId), db.getCoachLogo(client.coachId)]);
        return {
          clientName: db.firstName(client.name),
          coachName,
          coachLogo: logoDataUrl(logo),
          goal: client.goal,
          daysPerWeek: client.daysPerWeek,
          questions: form.questions,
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
        limited("publicSubmit", null, input.token);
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
        // Checked against the coach's form as it is now (it may have changed since the page opened).
        const read = readSubmission((await db.getCheckInQuestions(client.coachId)).questions, input.answers);
        if (!read.ok) throw new TRPCError({ code: "BAD_REQUEST", message: read.error });
        const answers: CheckInAnswers = read.answers;
        // A double tap, refresh or retried send of the same answers isn't a new check-in.
        if (await db.findRecentDuplicateCheckIn(client.id, answers, DUPLICATE_WINDOW_MS)) {
          return { saved: true } as const;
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
        return { saved: true } as const;
      }),
  }),

  /**
   * Public client self-logging behind the same private token as the check-in
   * form, so "Revoke old link" turns both off. A link only ever reaches its own
   * client's entries, and clients may change entries for 24 hours.
   */
  clientLogs: router({
    view: publicProcedure.input(tokenInput).query(async ({ ctx, input }) => {
      limited("publicLogRead", ctx.req, input.token);
      const client = await clientForLogLink(ctx, input.token);
      const [logs, programExercises, coachName, photoCount, logo] = await Promise.all([
        db.listClientLogs(client.id, shiftIsoDays(todayIso(), -CLIENT_HISTORY_DAYS)),
        db.getAssignedProgramExercises(client.id),
        db.getCoachName(client.coachId),
        photosEnabled() ? db.countActivePhotos(client.id) : Promise.resolve(0),
        db.getCoachLogo(client.coachId),
      ]);
      const suggestions = uniqueExercises([
        client.focusLift,
        ...programExercises,
        ...logs.lifts.map(lift => lift.exercise),
      ]);
      return {
        firstName: client.name.trim().split(/\s+/)[0] || "there",
        coachName,
        coachLogo: logoDataUrl(logo),
        today: todayIso(),
        suggestions,
        bodyweights: logs.bodyweights,
        lifts: logs.lifts,
        /** Clients only ever see how many photos they've sent, never the photos. */
        photos: { enabled: photosEnabled(), count: photoCount, max: MAX_PHOTOS_PER_CLIENT },
      };
    }),

    logBodyweight: publicProcedure
      .input(tokenInput.extend({ entry: z.unknown() }))
      .mutation(async ({ ctx, input }) => {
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
        limited("publicLogWrite", ctx.req, input.token);
        const entry = parseEntry(liftInputSchema, input.entry);
        const client = await clientForLogLink(ctx, input.token);
        await enforceDailyLogCap(client.id);
        return { id: await db.addLift(client.id, entry) };
      }),

    updateLift: publicProcedure
      .input(tokenInput.extend({ id: z.number().int().positive(), entry: z.unknown() }))
      .mutation(async ({ ctx, input }) => {
        limited("publicLogWrite", ctx.req, input.token);
        const entry = parseEntry(liftInputSchema, input.entry);
        const client = await clientForLogLink(ctx, input.token);
        if (!(await db.updateClientLift(client.id, input.id, entry))) throw entryLocked();
        return { saved: true } as const;
      }),

    deleteEntry: publicProcedure
      .input(tokenInput.extend({ kind: z.enum(["bodyweight", "lift"]), id: z.number().int().positive() }))
      .mutation(async ({ ctx, input }) => {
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
