/**
 * Running the private beta: who's getting value (activity) and whether they'd
 * pay (the pricing survey). Plain data and functions shared by server and page.
 */

export type ActivityStatus = "active" | "slowing" | "not_started";

export type CoachActivity = {
  coachId: number;
  name: string;
  email: string;
  joinedAt: string;
  lastSignedIn: string;
  /** Real clients (sample data never counts). */
  clients: number;
  checkInsLast7: number;
  checkInsTotal: number;
  programsLast7: number;
  /** AI program drafts, summaries, replies and nudges counted for this coach. */
  aiRequestsLast7: number;
  status: ActivityStatus;
  statusReason: string;
  /** Their pricing-survey answer, if they've given one. */
  survey: PricingSurveyAnswer | null;
};

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Not started: no real client has checked in yet (they need help setting up).
 * Active: logged in this week and something happened this week (a check-in
 * arrived or a program was built). Slowing down: started, but quiet this week.
 */
export function activityStatus(
  input: { lastSignedIn: Date; clients: number; checkInsTotal: number; checkInsLast7: number; programsLast7: number },
  now = new Date()
): { status: ActivityStatus; reason: string } {
  const daysAway = Math.floor((now.getTime() - input.lastSignedIn.getTime()) / DAY_MS);
  if (input.clients === 0) return { status: "not_started", reason: "No clients added yet" };
  if (input.checkInsTotal === 0) return { status: "not_started", reason: "Clients added, but none has checked in yet" };
  const busyThisWeek = input.checkInsLast7 > 0 || input.programsLast7 > 0;
  if (daysAway <= 7 && busyThisWeek) return { status: "active", reason: "Logged in and busy this week" };
  if (daysAway > 7) return { status: "slowing", reason: `Hasn't logged in for ${daysAway} days` };
  return { status: "slowing", reason: "Logged in, but no check-ins or programs this week" };
}

export const ACTIVITY_LABEL: Record<ActivityStatus, string> = {
  active: "Active",
  slowing: "Slowing down",
  not_started: "Not started yet",
};

/* ------------------------------------------------------------- pricing survey */

/** Stored as a feedback row with this page, so it shows on Admin -> Feedback too. Bump to ask again. */
export const PRICING_SURVEY_PAGE = "survey:pricing-v1";
/** The price the survey asks about. Change it here. */
export const PRICING_SURVEY_PRICE = "R299 a month";
/** Coaches are asked once they've had this long to get value. */
export const PRICING_SURVEY_AFTER_DAYS = 14;

export const DISAPPOINTMENT = ["Very disappointed", "Somewhat disappointed", "Not disappointed"] as const;
export const WOULD_PAY = ["Yes", "Maybe", "No"] as const;

export type PricingSurveyAnswer = {
  disappointment: (typeof DISAPPOINTMENT)[number];
  wouldPay: (typeof WOULD_PAY)[number];
  whatWouldMakeItYes: string;
};

/** Readable on Admin -> Feedback, and parsed back for the activity page. */
export function formatSurveyMessage(answer: PricingSurveyAnswer): string {
  return [
    `How disappointed if CoachOS went away: ${answer.disappointment}`,
    `Would pay ${PRICING_SURVEY_PRICE}: ${answer.wouldPay}`,
    `What would make it a yes: ${answer.whatWouldMakeItYes.trim() || "(nothing written)"}`,
  ].join("\n");
}

export function parseSurveyMessage(message: string): PricingSurveyAnswer | null {
  const line = (prefix: RegExp) => message.split("\n").find(l => prefix.test(l))?.replace(prefix, "").trim();
  const disappointment = line(/^How disappointed if CoachOS went away:\s*/);
  const wouldPay = line(/^Would pay [^:]*:\s*/);
  const yes = line(/^What would make it a yes:\s*/) ?? "";
  if (!DISAPPOINTMENT.includes(disappointment as never) || !WOULD_PAY.includes(wouldPay as never)) return null;
  return {
    disappointment: disappointment as PricingSurveyAnswer["disappointment"],
    wouldPay: wouldPay as PricingSurveyAnswer["wouldPay"],
    whatWouldMakeItYes: yes === "(nothing written)" ? "" : yes,
  };
}
