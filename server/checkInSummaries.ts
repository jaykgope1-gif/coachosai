import type { CheckInAnswers } from "@shared/coach";
import { reserveAiRequest } from "./aiBudget";
import { summarizeCheckIn } from "./ai";
import * as db from "./db";

/**
 * Summarises a client's check-in after it has been saved, in the background,
 * so the client's phone never waits on the AI. If anything fails (AI down or
 * slow, the coach's daily allowance used up, a restart), the check-in simply
 * stays "summary pending" and the coach can retry it from Check-ins.
 */
export async function summarizeSavedCheckIn(
  checkInId: number,
  client: { id: number; coachId: number; name: string; goal: string; daysPerWeek: number },
  answers: CheckInAnswers
): Promise<boolean> {
  try {
    await reserveAiRequest(client.coachId, "summary");
    const result = await summarizeCheckIn({
      clientName: client.name,
      goal: client.goal,
      sessionsPlanned: client.daysPerWeek,
      answers,
      previousSummary: null,
    });
    await db.updateCheckInSummary(checkInId, result.summary, result.flag, result.flagReason);
    return true;
  } catch (error) {
    console.warn(
      "[AI] Check-in saved with summary pending",
      JSON.stringify({ checkInId, clientId: client.id, reason: error instanceof Error ? error.message : String(error) })
    );
    return false;
  }
}
