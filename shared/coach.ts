/**
 * Domain types shared by the server and the browser bundle.
 * Keep this file free of runtime dependencies: it is imported from both sides.
 */

export type ClientStatus = "on_track" | "needs_attention" | "at_risk";

export type ExperienceLevel = "Beginner" | "Intermediate" | "Advanced";

export type CheckInFlag = "ok" | "attention";

export type ProgramStatus = "draft" | "assigned";

/** The five questions on the client-facing check-in form. */
export type CheckInAnswers = {
  /** 1 (drained) – 5 (great) */
  energy: number;
  /** Sessions actually completed this week. */
  sessionsCompleted: number;
  /** 1 (poor) – 5 (excellent) */
  sleep: number;
  /** Free text; "None" when nothing is bothering them. */
  pain: string;
  /** Free text; what they want help with next week. */
  helpRequest: string;
};

export type CheckInSummary = {
  summary: string;
  flag: CheckInFlag;
  flagReason: string;
};

/**
 * A check-in whose AI summary has not been produced yet (the model was
 * unavailable when the client submitted) is stored with an empty summary,
 * flagged so the coach sees it, and can be retried from the inbox.
 */
export const SUMMARY_PENDING_REASON = "AI summary pending: read the raw answers or retry the summary";

export function isSummaryPending(summary: string): boolean {
  return summary.trim().length === 0;
}

export type ProgramExercise = {
  /** Stable id so React keys survive edits. */
  id: string;
  name: string;
  sets: number;
  reps: string;
  notes: string;
};

export type ProgramDay = {
  id: string;
  day: string;
  focus: string;
  exercises: ProgramExercise[];
};

export type ProgramDraft = {
  title: string;
  summary: string;
  days: ProgramDay[];
  coachNotes: string;
};

/** One week on the progress chart. A value is null when nothing was logged for it that week. */
export type ProgressPoint = {
  label: string;
  weightKg: number | null;
  liftKg: number | null;
};

/**
 * Consent wording shown on the upload form. Each photo stores the version the
 * client agreed to; change the version whenever the wording changes.
 */
export const PHOTO_CONSENT_VERSION = "2026-10-30-v1";
export const PHOTO_CONSENT_TEXT =
  "I agree to my coach storing and viewing these photos for my coaching. Only my coach can see them.";
export const PHOTO_AGE_TEXT = "I confirm I am 18 or older.";

/** A progress photo as the coach sees it: links expire after a few minutes. */
export type ProgressPhoto = {
  id: number;
  takenOn: string;
  pose: "front" | "side" | "back" | "other" | null;
  width: number;
  height: number;
  uploadedAt: string;
  url: string;
  thumbUrl: string;
};

/** A bodyweight entry as shown to the client (their own) and the coach. */
export type BodyweightLog = {
  id: number;
  loggedOn: string;
  weightKg: number;
  createdAt: string;
  /** True while the client may still edit or delete it via their link. */
  editable: boolean;
};

export type LiftLog = {
  id: number;
  loggedOn: string;
  exercise: string;
  sets: number;
  reps: number;
  weightKg: number;
  note: string | null;
  createdAt: string;
  editable: boolean;
};

/** Early signs a client may be about to drop off (see server/dropOff.ts). */
export type DropOffKey = "quiet" | "never_started" | "energy_down" | "sleep_down" | "sessions_slipping" | "pain_repeat";
export type DropOffSignal = { key: DropOffKey; label: string };

/** A client's own progress, shown on their private pages (see server/clientProgress.ts). */
export type ClientProgress = {
  /** Weeks in a row with a check-in, up to this week (or last week, if this week's is still to come). */
  checkInStreakWeeks: number;
  checkInsTotal: number;
  /** Days with at least one lift logged in the last 30 days. */
  trainingDaysLast30: number;
  /** Heaviest weight per exercise, most recently set first (at most 20; the page shows 5). */
  personalBests: { exercise: string; weightKg: number; reps: number; loggedOn: string }[];
  bodyweight: { latestKg: number; changeKg: number | null; sinceDay: string | null } | null;
};

export type ClientSummary = {
  id: number;
  name: string;
  email: string | null;
  /** Optional WhatsApp number, international digits (coach-only data). */
  whatsappNumber: string | null;
  goal: string;
  experienceLevel: string;
  daysPerWeek: number;
  status: ClientStatus;
  statusReason: string;
  focusLift: string;
  currentWeightKg: number;
  lastCheckInAt: string | null;
  daysSinceCheckIn: number | null;
  /** Sessions done vs planned, %. Meaningless (and shown as "—") while awaitingFirstCheckIn. */
  weeklyAdherence: number;
  /** True until the client's first check-in: there is nothing to measure yet. */
  awaitingFirstCheckIn: boolean;
  missedCheckIns: number;
  unreadCheckIns: number;
  /** Early drop-off warnings from the last few check-ins; empty when nothing stands out. */
  dropOffSignals: DropOffSignal[];
  /** Unread check-ins that were flagged: the first thing a coach should read. */
  unreadFlaggedCheckIns: number;
  /** Private token behind the client's check-in and training log links (coach-only data). */
  checkInToken: string;
  /** Flag on the newest check-in — drives the dashboard alert panel. */
  lastCheckInFlag: CheckInFlag | null;
  isSample: boolean;
};

export type ClientDetail = ClientSummary & {
  equipment: string;
  injuriesNotes: string;
  startWeightKg: number;
  sessionsPlanned: number;
  sessionsCompleted: number;
  startedOn: string;
  /** From the client's own logs when they have any; otherwise the stored sample series. */
  progress: ProgressPoint[];
  /** Self-logged entries, newest first (last 180 days). */
  bodyweightLogs: BodyweightLog[];
  liftLogs: LiftLog[];
  /** Most recent day the client logged anything, YYYY-MM-DD. */
  lastLoggedOn: string | null;
  latestBodyweightKg: number | null;
  /** Heaviest weight in the most recent log of the key lift. */
  latestFocusLiftKg: number | null;
  sessions: {
    id: number;
    performedAt: string;
    name: string;
    focus: string;
    volumeKg: number;
    status: "completed" | "missed";
  }[];
  checkIns: CheckInRecord[];
  notes: string;
  notesUpdatedAt: string | null;
  assignedProgram: SavedProgram | null;
  latestDraft: SavedProgram | null;
  isSample: boolean;
};

export type CheckInRecord = {
  id: number;
  clientId: number;
  clientName: string;
  submittedAt: string;
  answers: CheckInAnswers;
  summary: string;
  /** True when the AI summary still has to be generated (see isSummaryPending). */
  summaryPending: boolean;
  flag: CheckInFlag;
  flagReason: string;
  source: "sample" | "form";
  isRead: boolean;
};

export type SavedProgram = {
  id: number;
  clientId: number;
  clientName: string;
  title: string;
  summary: string;
  coachNotes: string;
  days: ProgramDay[];
  status: ProgramStatus;
  createdAt: string;
  updatedAt: string;
  shareToken: string | null;
};

export const STATUS_LABEL: Record<ClientStatus, string> = {
  on_track: "On track",
  needs_attention: "Needs attention",
  at_risk: "At risk",
};

export const CHECK_IN_QUESTIONS = [
  { key: "energy", label: "How was your energy this week?", hint: "1 = drained, 5 = great" },
  { key: "sessionsCompleted", label: "How many sessions did you complete?", hint: "Just the number" },
  { key: "sleep", label: "How well did you sleep?", hint: "1 = poorly, 5 = excellent" },
  { key: "pain", label: "Any pain, niggles or injuries?", hint: "\"None\" is a fine answer" },
  { key: "helpRequest", label: "What's one thing you want help with next week?", hint: "One line is plenty" },
] as const;
