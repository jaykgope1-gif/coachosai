/**
 * Turns the first input-validation problem into one plain sentence, e.g.
 * "Notes are too long (at most 5000 characters)." instead of a JSON dump.
 */

type Issue = {
  code?: string;
  path?: PropertyKey[];
  message?: string;
  origin?: string;
  format?: string;
  minimum?: number | bigint;
  maximum?: number | bigint;
};

const LABELS: Record<string, string> = {
  body: "the notes",
  confirmName: "the client's name",
  confirmText: "the confirmation word",
  consent: "the consent box",
  currentPassword: "your current password",
  newPassword: "the new password",
  daysPerWeek: "sessions per week",
  experienceLevel: "experience level",
  focusLift: "the tracked lift",
  helpRequest: "what you want help with",
  injuriesNotes: "the injury notes",
  inviteCode: "the invite code",
  loggedOn: "the date",
  sessionsCompleted: "sessions completed",
  weightKg: "the weight",
};

function label(path: PropertyKey[] | undefined): string {
  const key = [...(path ?? [])].reverse().find(part => typeof part === "string") as string | undefined;
  if (!key) return "this entry";
  return LABELS[key] ?? key.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
}

const capitalise = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Messages written for people (our own schema messages) are passed through unchanged. */
function isTechnical(message: string): boolean {
  return /^(invalid|too (big|small)|expected|required)/i.test(message.trim()) || message.includes("expected");
}

export function friendlyValidationMessage(issues: Issue[]): string {
  const issue = issues[0];
  if (!issue) return "Please check the form and try again.";
  if (issue.message && !isTechnical(issue.message)) return issue.message;
  const field = label(issue.path);
  const min = issue.minimum === undefined ? undefined : Number(issue.minimum);
  const max = issue.maximum === undefined ? undefined : Number(issue.maximum);
  switch (issue.code) {
    case "too_big":
      if (issue.origin === "string") return `${capitalise(field)}: too long (at most ${max} characters).`;
      if (issue.origin === "array") return `${capitalise(field)}: too many (at most ${max}).`;
      return `${capitalise(field)} must be ${max} or less.`;
    case "too_small":
      if (issue.origin === "string") return min === 1 ? `Please fill in ${field}.` : `${capitalise(field)}: at least ${min} characters, please.`;
      if (issue.origin === "array") return `${capitalise(field)}: add at least ${min}.`;
      return `${capitalise(field)} must be at least ${min}.`;
    case "invalid_format":
      return issue.format === "email" ? "Please enter a valid email address." : `Please check ${field}.`;
    case "invalid_value":
      return field === "the consent box" ? "Please tick the consent box." : `Please check ${field}.`;
    case "invalid_type":
      return `Please fill in ${field}.`;
    default:
      return `Please check ${field}.`;
  }
}
