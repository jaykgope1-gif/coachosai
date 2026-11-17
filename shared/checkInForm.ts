/**
 * Each coach's weekly check-in form: the questions, their order and type.
 * Shared by the server (validation, saving answers) and the browser (the form
 * editor and the client's form). Keep it free of runtime dependencies.
 *
 * The five standard questions keep fixed ids and a "role": their answers are
 * stored under the same keys as always (energy, sessionsCompleted, sleep,
 * pain, helpRequest), so the flag rules, the AI summary and the "This week"
 * signals keep working. A coach can reword, reorder or remove them, but not
 * change their type. Their own questions are stored alongside, with the
 * wording at the time.
 */
import type { CheckInAnswers, CustomAnswer } from "./coach";

export type QuestionType = "scale" | "number" | "text" | "yesno";
export type QuestionRole = "energy" | "sessionsCompleted" | "sleep" | "pain" | "helpRequest";

export type CheckInQuestion = {
  /** Stable id: the role name for standard questions, "q-…" for the coach's own. */
  id: string;
  type: QuestionType;
  label: string;
  hint: string;
  /** Text and yes/no only: the client must answer. Scales and numbers always have a value. */
  required: boolean;
  role: QuestionRole | null;
  /** Scale only: words under 1 and 5. */
  lowLabel?: string;
  highLabel?: string;
};

export const MAX_QUESTIONS = 12;
export const MAX_LABEL = 140;
export const MAX_HINT = 160;
export const MAX_SCALE_LABEL = 24;
/** Same limit as the original form's free-text answers. */
export const MAX_TEXT_ANSWER = 500;
export const MAX_NUMBER = 999;

export const QUESTION_TYPE_LABEL: Record<QuestionType, string> = {
  scale: "1–5 scale",
  number: "Number",
  text: "Short text",
  yesno: "Yes / no",
};

/** The type each standard question must keep, and what it feeds. */
export const ROLE_INFO: Record<QuestionRole, { type: QuestionType; feeds: string; check: string }> = {
  energy: { type: "scale", feeds: "the low-energy and energy-trend checks", check: "Energy" },
  sessionsCompleted: { type: "number", feeds: "the missed-sessions checks", check: "Sessions done" },
  sleep: { type: "scale", feeds: "the poor-sleep check", check: "Sleep" },
  pain: { type: "text", feeds: "the pain check", check: "Pain" },
  helpRequest: { type: "text", feeds: "the 'asked for help' prompt", check: "Help request" },
};

export const ROLES = Object.keys(ROLE_INFO) as QuestionRole[];

/** The original five questions: every coach starts with these. */
export const DEFAULT_QUESTIONS: CheckInQuestion[] = [
  { id: "energy", role: "energy", type: "scale", label: "How was your energy this week?", hint: "", required: true, lowLabel: "Drained", highLabel: "Great" },
  { id: "sessionsCompleted", role: "sessionsCompleted", type: "number", label: "How many sessions did you complete?", hint: "", required: true },
  { id: "sleep", role: "sleep", type: "scale", label: "How well did you sleep?", hint: "", required: true, lowLabel: "Poorly", highLabel: "Excellent" },
  { id: "pain", role: "pain", type: "text", label: "Any pain, niggles or injuries?", hint: "“None” is a fine answer.", required: false },
  { id: "helpRequest", role: "helpRequest", type: "text", label: "What's one thing you want help with next week?", hint: "One line is plenty.", required: false },
];

/** Largest number accepted for a number question (sessions keep their old cap of 30). */
export function numberMax(question: CheckInQuestion): number {
  return question.role === "sessionsCompleted" ? 30 : MAX_NUMBER;
}

/** Problems with a form the coach wants to save; empty when it's fine. */
export function validateQuestions(questions: CheckInQuestion[]): string[] {
  const errors: string[] = [];
  if (questions.length === 0) errors.push("Keep at least one question.");
  if (questions.length > MAX_QUESTIONS) errors.push(`Up to ${MAX_QUESTIONS} questions.`);
  const ids = new Set<string>();
  const roles = new Set<QuestionRole>();
  questions.forEach((question, index) => {
    const where = `Question ${index + 1}`;
    if (!/^[a-zA-Z][\w-]{0,39}$/.test(question.id) || ids.has(question.id)) errors.push(`${where}: invalid id.`);
    ids.add(question.id);
    if (!(question.type in QUESTION_TYPE_LABEL)) errors.push(`${where}: unknown type.`);
    const label = question.label.trim();
    if (label.length < 3) errors.push(`${where}: write the question (at least 3 characters).`);
    if (label.length > MAX_LABEL) errors.push(`${where}: keep the question under ${MAX_LABEL} characters.`);
    if (question.hint.length > MAX_HINT) errors.push(`${where}: keep the hint under ${MAX_HINT} characters.`);
    if ((question.lowLabel ?? "").length > MAX_SCALE_LABEL || (question.highLabel ?? "").length > MAX_SCALE_LABEL) {
      errors.push(`${where}: keep the scale words under ${MAX_SCALE_LABEL} characters.`);
    }
    if (question.role) {
      if (!(question.role in ROLE_INFO) || question.id !== question.role || roles.has(question.role)) errors.push(`${where}: invalid standard question.`);
      else if (question.type !== ROLE_INFO[question.role].type) errors.push(`${where}: a standard question keeps its type.`);
      roles.add(question.role);
    } else if ((ROLES as string[]).includes(question.id)) {
      errors.push(`${where}: invalid id.`);
    }
  });
  return errors;
}

/** Standard questions not on this form: their checks can't run ("Not enough data"). */
export function missingRoles(questions: CheckInQuestion[]): QuestionRole[] {
  return ROLES.filter(role => !questions.some(question => question.role === role));
}

/**
 * Checks a client's answers against the coach's current form and turns them
 * into what is stored. Answers are keyed by question id; unknown ids are ignored.
 */
export function readSubmission(
  questions: CheckInQuestion[],
  raw: Record<string, unknown>
): { ok: true; answers: CheckInAnswers } | { ok: false; error: string } {
  const answers: CheckInAnswers = {};
  const custom: CustomAnswer[] = [];
  for (const question of questions) {
    const value = raw[question.id];
    let stored: number | string | boolean | null;
    switch (question.type) {
      case "scale": {
        if (!Number.isInteger(value) || (value as number) < 1 || (value as number) > 5) return { ok: false, error: `“${question.label}”: choose 1 to 5.` };
        stored = value as number;
        break;
      }
      case "number": {
        const max = numberMax(question);
        if (!Number.isInteger(value) || (value as number) < 0 || (value as number) > max) return { ok: false, error: `“${question.label}”: a whole number from 0 to ${max}.` };
        stored = value as number;
        break;
      }
      case "text": {
        const text = typeof value === "string" ? value.trim() : "";
        if (text.length > MAX_TEXT_ANSWER) return { ok: false, error: `“${question.label}”: keep it under ${MAX_TEXT_ANSWER} characters.` };
        if (question.required && !text) return { ok: false, error: `“${question.label}”: please answer this one.` };
        stored = text;
        break;
      }
      case "yesno": {
        if (typeof value !== "boolean") {
          if (question.required || (value !== null && value !== undefined)) return { ok: false, error: `“${question.label}”: choose yes or no.` };
          stored = null;
        } else {
          stored = value;
        }
        break;
      }
    }
    if (question.role) (answers as Record<string, unknown>)[question.role] = stored;
    else custom.push({ id: question.id, label: question.label.trim(), type: question.type, value: stored });
  }
  if (custom.length > 0) answers.custom = custom;
  return { ok: true, answers };
}

/** A custom answer as text for the coach ("Yes", "4/5", "None given"). */
export function formatCustomAnswer(answer: CustomAnswer): string {
  if (answer.value === null || answer.value === "") return "No answer";
  if (answer.type === "yesno") return answer.value ? "Yes" : "No";
  if (answer.type === "scale") return `${answer.value}/5`;
  return String(answer.value);
}
