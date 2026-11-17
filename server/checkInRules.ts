import type { CheckInAnswers, CheckInSummary } from "@shared/coach";

/**
 * Plain rules that flag a check-in whatever the AI says. The AI writes the
 * summary, but it can be talked out of a flag by what a client types; these
 * rules can't. A check-in is flagged when any rule fires OR the AI flags it.
 */

/** Answers that mean "nothing to report" in the pain box. */
const NOTHING_TO_REPORT = /^(none|no|nope|nothing|nil|n\/?a|-+|all good|all fine|fine|good|ok(ay)?|no pain|none reported|nothing to report)[.!]*$/i;

/**
 * True when the pain answer says anything other than a clear "nothing"
 * ("none", "no", "n/a", "all good"…). Any other text counts, even a
 * reassuring one, so a real niggle is never missed.
 */
export function reportsPain(text: string | null | undefined): boolean {
  const clean = (text ?? "").trim();
  return clean.length > 0 && !NOTHING_TO_REPORT.test(clean);
}

/** Help-request answers that ask for nothing ("Nothing specific, happy with the plan"). */
const NO_REQUEST =
  /^(none|no|nope|nothing|nil|n\/?a|-+|not really|nothing (specific|really|in particular|much)|all good|all fine|happy (with|as)|keep (it|going|doing)|same( as| again)?|more of the same|just keep|i'?m good)\b/i;

/** True when the client actually asked for something in "one thing you want help with". */
export function asksForHelp(text: string | null | undefined): boolean {
  const clean = (text ?? "").trim();
  return clean.length > 1 && !NO_REQUEST.test(clean);
}

export function ruleFlagReasons(answers: CheckInAnswers, sessionsPlanned: number): string[] {
  const reasons: string[] = [];
  if (reportsPain(answers.pain)) reasons.push("Pain or niggle reported");
  // Each rule needs its question on the coach's form; a missing answer can't fire it.
  if (answers.energy !== undefined && answers.energy <= 2) reasons.push(`Low energy (${answers.energy}/5)`);
  if (answers.sleep !== undefined && answers.sleep <= 2) reasons.push(`Poor sleep (${answers.sleep}/5)`);
  if (answers.sessionsCompleted !== undefined && sessionsPlanned > 0 && answers.sessionsCompleted / sessionsPlanned < 0.7) {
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
    text(a.helpRequest) === text(b.helpRequest) &&
    JSON.stringify((a.custom ?? []).map(answer => [answer.id, typeof answer.value === "string" ? text(answer.value) : answer.value])) ===
      JSON.stringify((b.custom ?? []).map(answer => [answer.id, typeof answer.value === "string" ? text(answer.value) : answer.value]))
  );
}
