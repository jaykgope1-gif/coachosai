import type { CheckInAnswers, CheckInSummary } from "@shared/coach";

/**
 * Plain rules that flag a check-in whatever the AI says. The AI writes the
 * summary, but it can be talked out of a flag by what a client types; these
 * rules can't. A check-in is flagged when any rule fires OR the AI flags it.
 */

/** Answers that mean "nothing to report" in the pain box. */
const NOTHING_TO_REPORT = /^(none|no|nope|nothing|nil|n\/?a|-+|all good|all fine|fine|good|ok(ay)?|no pain|none reported|nothing to report)[.!]*$/i;

/** True when the pain box says something other than "none", "all good" and the like. */
export function painReported(answers: Pick<CheckInAnswers, "pain">): boolean {
  const pain = (answers.pain ?? "").trim();
  return Boolean(pain) && !NOTHING_TO_REPORT.test(pain);
}

export function ruleFlagReasons(answers: CheckInAnswers, sessionsPlanned: number): string[] {
  const reasons: string[] = [];
  if (painReported(answers)) reasons.push("Pain or niggle reported");
  if (answers.energy <= 2) reasons.push(`Low energy (${answers.energy}/5)`);
  if (answers.sleep <= 2) reasons.push(`Poor sleep (${answers.sleep}/5)`);
  if (sessionsPlanned > 0 && answers.sessionsCompleted / sessionsPlanned < 0.7) {
    reasons.push(`${answers.sessionsCompleted} of ${sessionsPlanned} sessions done`);
  }
  return reasons;
}

/** Adds the rule reasons to the AI's verdict; rules can raise a flag, never lower one. */
export function applyFlagRules(ai: CheckInSummary, rules: string[]): CheckInSummary {
  if (rules.length === 0) return ai;
  const aiReason = ai.flag === "attention" ? ai.flagReason.trim() : "";
  const reasons = [...rules];
  if (aiReason && !reasons.some(reason => reason.toLowerCase() === aiReason.toLowerCase())) reasons.push(aiReason);
  return { summary: ai.summary, flag: "attention", flagReason: reasons.join(" · ").slice(0, 500) };
}

/**
 * Removes anything that could close or reopen the section the prompt reserves
 * for the client's own words, so a client can't step outside it.
 */
export function cleanClientText(text: string): string {
  return text.replace(/<\s*\/?\s*CHECKIN_TEXT\s*>/gi, "").trim();
}

/** Same answers (ignoring spacing and case in the text boxes)? Used to drop double submissions. */
export function sameAnswers(a: CheckInAnswers, b: CheckInAnswers): boolean {
  const text = (value: string | undefined) => (value ?? "").trim().replace(/\s+/g, " ").toLowerCase();
  return (
    a.energy === b.energy &&
    a.sleep === b.sleep &&
    a.sessionsCompleted === b.sessionsCompleted &&
    text(a.pain) === text(b.pain) &&
    text(a.helpRequest) === text(b.helpRequest)
  );
}
