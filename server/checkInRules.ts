import type { CheckInAnswers, CheckInSummary } from "@shared/coach";

/**
 * Plain rules that flag a check-in whatever the AI says. The AI writes the
 * summary, but it can be talked out of a flag by what a client types; these
 * rules can't. A check-in is flagged when any rule fires OR the AI flags it.
 */

/** Answers that mean "nothing to report" in the pain box. */
const NOTHING_TO_REPORT = /^(none|no|nope|nothing|nil|n\/?a|-+|all good|all fine|fine|good|ok(ay)?|no pain|none reported|nothing to report)[.!]*$/i;

/** Words that mean something is bothering the client. */
const CONCERN =
  /\b(sore|soreness|pain|painful|hurts?|hurting|aches?|aching|achy|tight|tightness|tweak(ed)?|niggles?|niggly|stiff|stiffness|sharp|swollen|swelling|worse|injur\w*|strain\w*|sprain\w*|pulled|cramp\w*|creaky|grumbly|flare\w*|twinge\w*|tender|bruis\w*|clicking|popped|numb\w*|tingl\w*|throb\w*|irritat\w*|bother\w*|not (great|good|right|fine|ok(ay)?))\b/i;
/** Words that mean it's fine ("Left knee felt fine all week"). */
const REASSURING = /\b(fine|good|great|better|healed|resolved|recovered|settled|all clear|ok(ay)?|perfect|solid|strong|no issues?|no problems?)\b/i;
/** "No pain", "pain-free": a concern word that is negated, so it doesn't count. */
const NEGATED_CONCERN_SOURCE = String.raw`\b(no|zero|without|free of)\s+(pain|aches?|soreness|niggles?|issues?|problems?)\b|\bpain[- ]free\b`;
const NEGATED_CONCERN = new RegExp(NEGATED_CONCERN_SOURCE, "i");
const NEGATED_CONCERN_ALL = new RegExp(NEGATED_CONCERN_SOURCE, "gi");

/**
 * True when the pain answer reports something. Clear "nothing" answers and
 * reassuring ones with no concern word ("knee felt fine all week") don't
 * count; anything unclear still does, so a real niggle isn't missed.
 */
export function reportsPain(text: string | null | undefined): boolean {
  const clean = (text ?? "").trim();
  if (!clean || NOTHING_TO_REPORT.test(clean)) return false;
  const concern = CONCERN.test(clean.replace(NEGATED_CONCERN_ALL, ""));
  if (!concern && (REASSURING.test(clean) || NEGATED_CONCERN.test(clean))) return false;
  return true;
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
