import * as db from "./db";

/**
 * Daily AI allowances, stored in the database so they survive restarts and
 * can't be reset by switching IP address. Every slot is taken in one atomic
 * database step, so requests arriving at the same moment can't all slip
 * under a limit together.
 *
 * - Per coach: a request is one program draft or one check-in summary (it may
 *   make up to two model calls). Summaries of a client's own check-in count
 *   towards that client's coach, so a client link can't run up the bill. A
 *   request that never got an answer from the model is given back.
 * - Global: a hard ceiling on model calls per day across every coach. Each
 *   call takes a slot just before it is sent (see takeGlobalAiCall), retries
 *   included. The real money backstop is still the spend cap set at Google.
 */
export const AI_REQUESTS_PER_COACH_PER_DAY = { program: 12, summary: 60 } as const;
const DEFAULT_GLOBAL_CALLS_PER_DAY = 600;

export type AiKind = keyof typeof AI_REQUESTS_PER_COACH_PER_DAY;

/** AI_DAILY_CALL_LIMIT, or the default when unset or not a positive whole number. */
export function globalDailyCallLimit(): number {
  const value = Number(process.env.AI_DAILY_CALL_LIMIT);
  return Number.isInteger(value) && value > 0 ? value : DEFAULT_GLOBAL_CALLS_PER_DAY;
}

export class AiLimitError extends Error {
  constructor(message: string, readonly scope: "coach" | "global") {
    super(message);
    this.name = "AiLimitError";
  }
}

const GLOBAL_LIMIT_MESSAGE = "The AI has reached today's limit for everyone. It resets at midnight.";

/**
 * Checks the global ceiling, then takes one of the coach's slots for today.
 * Throws AiLimitError (without calling the model) when either is used up.
 */
export async function reserveAiRequest(coachId: number, kind: AiKind): Promise<void> {
  if ((await db.aiSlotsUsed(db.ALL_COACHES_AI_ROW, "summary")) >= globalDailyCallLimit()) {
    console.warn("[AI] Global daily call limit reached", JSON.stringify({ limit: globalDailyCallLimit() }));
    throw new AiLimitError(GLOBAL_LIMIT_MESSAGE, "global");
  }
  if (!(await db.takeAiSlot(coachId, kind, AI_REQUESTS_PER_COACH_PER_DAY[kind]))) {
    throw new AiLimitError(
      kind === "program"
        ? `You've used today's ${AI_REQUESTS_PER_COACH_PER_DAY.program} AI program drafts. They reset at midnight.`
        : `You've used today's ${AI_REQUESTS_PER_COACH_PER_DAY.summary} AI summaries. Check-ins are still saved; retry their summaries tomorrow.`,
      "coach"
    );
  }
}

/** Gives a coach's slot back when the model never answered (AI off, out of global calls, or down). */
export async function releaseAiRequest(coachId: number, kind: AiKind): Promise<void> {
  await db.giveBackAiSlot(coachId, kind).catch(error =>
    console.warn("[AI] Allowance not given back:", error instanceof Error ? error.message : String(error))
  );
}

/** Takes one global model-call slot right before a call is sent; throws when today's ceiling is reached. */
export async function takeGlobalAiCall(): Promise<void> {
  if (!(await db.takeAiSlot(db.ALL_COACHES_AI_ROW, "summary", globalDailyCallLimit()))) {
    console.warn("[AI] Global daily call limit reached", JSON.stringify({ limit: globalDailyCallLimit() }));
    throw new AiLimitError(GLOBAL_LIMIT_MESSAGE, "global");
  }
}
