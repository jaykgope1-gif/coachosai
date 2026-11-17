import type { PlannedVsDone } from "./coach";

/**
 * The weekly attention queue ("This week"): which clients need the coach this
 * week, why (the evidence), and what to do. Shared by the server and the
 * browser bundle, so keep it free of runtime dependencies.
 *
 * Signals are attention prompts for the coach, not risk predictions or
 * medical judgements: each one shows the data it came from.
 */

export type SignalSeverity = "high" | "medium" | "low";

export type SignalCode =
  | "no_first_checkin"
  | "gone_quiet"
  | "missed_streak"
  | "pain"
  | "low_recovery"
  | "low_adherence"
  | "adherence_dropping"
  | "energy_dropping"
  | "ai_flag"
  | "help_request"
  | "unread_checkin"
  | "no_program"
  | "program_stale"
  | "logging_stopped"
  | "planned_missed";

export type AttentionSignal = {
  code: SignalCode;
  severity: SignalSeverity;
  /** Short, plain reason: "Reported pain". */
  title: string;
  /** The data behind it: "Said “left knee sore after squats” on Mon 9 Nov". */
  evidence: string;
  /** The check-in the evidence comes from, when there is one. */
  checkInId?: number;
};

export type SuggestedActionKind =
  | "message"
  | "resend_checkin"
  | "read_checkin"
  | "review_program"
  | "build_program";

export type SuggestedAction = {
  kind: SuggestedActionKind;
  /** Imperative, one line: "Ask about the knee and adjust this week's plan". */
  label: string;
};

/** Where an item sits in the queue: high signals first, then medium, then low-only. */
export type AttentionTier = "urgent" | "this_week" | "if_time";

export type AttentionOutcome = "done" | "snoozed" | "dismissed";

export const OUTCOME_LABEL: Record<AttentionOutcome, string> = {
  done: "Done",
  snoozed: "Next week",
  dismissed: "Not needed",
};

export const TIER_LABEL: Record<AttentionTier, string> = {
  urgent: "Needs you first",
  this_week: "This week",
  if_time: "If you have time",
};

export type AttentionResolution = {
  id: number;
  outcome: AttentionOutcome;
  note: string | null;
  at: string;
};

export type AttentionItem = {
  clientId: number;
  clientName: string;
  isSample: boolean;
  /** Private token behind the client's check-in and log links (coach-only data). */
  checkInToken: string;
  /** International phone number for the WhatsApp reminder, or null (coach-only data). */
  phone: string | null;
  /** True when their check-in is overdue (or never sent): offer a reminder. */
  checkInOverdue: boolean;
  /** Assigned program against logged sessions; null without an assigned program. */
  plannedVsDone: PlannedVsDone | null;
  /** Checks their latest check-in couldn't feed (question removed or unanswered): "Not enough data". */
  notEnoughData: string[];
  tier: AttentionTier;
  /** Higher = more pressing; the queue is sorted by this. */
  score: number;
  signals: AttentionSignal[];
  action: SuggestedAction;
  /** A plain message the coach can copy, edit and send in their usual app. */
  messageDraft: string;
  /** Newest check-in, if any, for "Open check-in". */
  latestCheckInId: number | null;
  /** How the coach handled this client this week; null while open. */
  resolution: AttentionResolution | null;
  /** True when a new check-in arrived after the coach handled it, so it is open again. */
  reopenedByNewCheckIn: boolean;
};

export type WeeklyQueue = {
  /** Monday of this week, YYYY-MM-DD (server time zone). */
  weekStart: string;
  generatedAt: string;
  totalClients: number;
  /** Clients with nothing to look at this week. */
  clearCount: number;
  /** Standard questions missing from the coach's check-in form, and what they feed. */
  formMissing: { check: string; feeds: string }[];
  open: AttentionItem[];
  handled: AttentionItem[];
};

/** One row of a client's history of handled weeks (newest first). */
export type AttentionHistoryEntry = {
  id: number;
  weekStart: string;
  outcome: AttentionOutcome;
  note: string | null;
  /** The signal titles the coach was looking at when they acted. */
  signals: string[];
  at: string;
};

/** Reasons offered when the coach marks an item "Not needed". */
export const DISMISS_REASONS = [
  "Already handled outside CoachOS",
  "Client is on a planned break",
  "Expected — nothing to change",
  "Signal is wrong",
] as const;
