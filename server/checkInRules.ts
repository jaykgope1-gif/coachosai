import type { CheckInAnswers, CheckInSummary } from "@shared/coach";

/**
 * Plain rules that flag a check-in whatever the AI says. The AI writes the
 * summary, but it can be talked out of a flag by what a client types; these
 * rules can't. A check-in is flagged when any rule fires OR the AI flags it.
 */

/** Answers that mean "nothing to report" in the pain box. */
const NOTHING_TO_REPORT = /^(none|no|nope|nothing|nil|n\/?a|-+|all good|all fine|fine|good|ok(ay)?|no pain|none reported|nothing to report)[.!]*$/i;

/**
 * Words that mean "this needs a person to look", wherever the client typed
 * them. Clients often describe pain in the "wants help with" box instead of
 * the pain box, and a model can be talked out of flagging it.
 */
const URGENT_WORDS =
  /\b(chest|dizz\w*|faint\w*|black(ed)? out|pass(ed)? out|collaps\w*|numb\w*|tingl\w*|breathless\w*|short(ness)? of breath|can'?t breathe|palpitation\w*|heart|blood\w*|vomit\w*)\b/i;
const PAIN_WORDS =
  /\b(pain\w*|hurt\w*|injur\w*|sore\w*|ache\w*|aching|achy|niggl\w*|twing\w*|tweak\w*|strain\w*|sprain\w*|pulled|torn|tear|swell\w*|swollen|cramp\w*|stiff\w*|tender|throb\w*|sharp|burning|click\w*|pop(ped|ping)?|limp\w*|physio\w*|doctor|injection|surgery)\b/i;

/** Removes look-alike and invisible characters, so a full-width NONE or none followed by a zero-width space reads as none. */
const INVISIBLE = /[\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufeff]/g;
export function normaliseClientText(text: string): string {
  return text.normalize("NFKC").replace(INVISIBLE, "").trim();
}

export function ruleFlagReasons(answers: CheckInAnswers, sessionsPlanned: number): string[] {
  const reasons: string[] = [];
  const pain = normaliseClientText(answers.pain ?? "");
  const help = normaliseClientText(answers.helpRequest ?? "");
  if (URGENT_WORDS.test(pain) || URGENT_WORDS.test(help)) {
    reasons.push("Possible urgent symptom (e.g. chest, dizziness, numbness): read their words");
  }
  if (pain && !NOTHING_TO_REPORT.test(pain)) reasons.push("Pain or niggle reported");
  else if (PAIN_WORDS.test(help)) reasons.push("Pain mentioned in 'wants help with'");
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
