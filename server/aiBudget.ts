import * as db from "./db";

/**
 * Daily AI allowances, stored in the database so they survive restarts and
 * can't be reset by switching IP address.
 *
 * - Per coach: a request is one program draft, one check-in summary or one
 *   "This week" message draft (it may
 *   make up to two model calls). Summaries of a client's own check-in count
 *   towards that client's coach, so a client link can't run up the bill.
 * - Global: a hard ceiling on model calls per day across every coach, counted
 *   from the AI usage totals (retries included). The real money backstop is
 *   still the spend cap set at Google.
 */
export const AI_REQUESTS_PER_COACH_PER_DAY = { program: 12, summary: 60, message: 40 } as const;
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

/**
 * Checks the global ceiling, then counts this request against the coach.
 * Throws AiLimitError (without calling the model) when either is used up.
 */
export async function reserveAiRequest(coachId: number, kind: AiKind): Promise<void> {
  if ((await db.aiCallsToday()) >= globalDailyCallLimit()) {
    console.warn("[AI] Global daily call limit reached", JSON.stringify({ limit: globalDailyCallLimit() }));
    throw new AiLimitError("The AI has reached today's limit for everyone. It resets at midnight.", "global");
  }
  const used = await db.addCoachAiRequest(coachId, kind);
  if (used > AI_REQUESTS_PER_COACH_PER_DAY[kind]) {
    throw new AiLimitError(
      kind === "program"
        ? `You've used today's ${AI_REQUESTS_PER_COACH_PER_DAY.program} AI program drafts. They reset at midnight.`
        : kind === "message"
          ? `You've used today's ${AI_REQUESTS_PER_COACH_PER_DAY.message} AI message drafts. The suggested messages still work; AI drafts reset at midnight.`
          : `You've used today's ${AI_REQUESTS_PER_COACH_PER_DAY.summary} AI summaries. Check-ins are still saved; retry their summaries tomorrow.`,
      "coach"
    );
  }
}
