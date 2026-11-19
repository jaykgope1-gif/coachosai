/**
 * "Your week with CoachOS": what the app did for a coach in the last 7 days,
 * from real clients only (sample data never counts). Plain data and
 * functions, shared by the server (counts) and the dashboard (display).
 */
export type WeeklyValue = {
  /** Check-ins received from clients. */
  checkIns: number;
  /** Of those, how many the AI summarised (the coach read two lines instead of the raw answers). */
  summarised: number;
  /** Check-ins flagged for the coach's attention (pain, low energy or sleep, missed sessions). */
  flagged: number;
  /** AI program drafts written for this coach. */
  aiProgramDrafts: number;
  /** Programs saved as a draft or assigned. */
  programsSaved: number;
  programsAssigned: number;
  /** Bodyweight and lift entries clients logged themselves. */
  logEntries: number;
  /** Clients who checked in or logged training. */
  activeClients: number;
  /** Real (non-sample) clients on the roster. */
  realClients: number;
};

/**
 * Deliberately modest assumptions, shown to the coach under "How is this
 * worked out?": reading raw answers and deciding what matters vs. reading a
 * two-line summary; writing a weekly program from scratch vs. editing a draft.
 */
export const MINUTES_SAVED = { perSummarisedCheckIn: 4, perProgramFromDraft: 30 } as const;

/** Programs count only when saved from an AI draft, so re-saving one draft doesn't add up. */
export function programsFromDrafts(value: Pick<WeeklyValue, "aiProgramDrafts" | "programsSaved">): number {
  return Math.min(value.aiProgramDrafts, value.programsSaved);
}

export function estimateMinutesSaved(value: Pick<WeeklyValue, "summarised" | "aiProgramDrafts" | "programsSaved">): number {
  return value.summarised * MINUTES_SAVED.perSummarisedCheckIn + programsFromDrafts(value) * MINUTES_SAVED.perProgramFromDraft;
}

/** 0 -> "0 min", 43 -> "about 45 min", 130 -> "about 2 h 10 min" (rounded to 5 minutes). */
export function formatMinutes(minutes: number): string {
  if (minutes <= 0) return "0 min";
  const rounded = Math.max(5, Math.round(minutes / 5) * 5);
  const hours = Math.floor(rounded / 60);
  const rest = rounded % 60;
  if (hours === 0) return `about ${rest} min`;
  return rest === 0 ? `about ${hours} h` : `about ${hours} h ${rest} min`;
}

export const EMPTY_WEEK: WeeklyValue = {
  checkIns: 0,
  summarised: 0,
  flagged: 0,
  aiProgramDrafts: 0,
  programsSaved: 0,
  programsAssigned: 0,
  logEntries: 0,
  activeClients: 0,
  realClients: 0,
};
