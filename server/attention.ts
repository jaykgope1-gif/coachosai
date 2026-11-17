import type {
  AttentionItem,
  AttentionOutcome,
  AttentionSignal,
  AttentionTier,
  SignalCode,
  SignalSeverity,
  SuggestedAction,
  WeeklyQueue,
} from "@shared/attention";
import type { CheckInAnswers, CheckInFlag, ProgramDay } from "@shared/coach";
import { plannedVsDone, type LoggedLift, type LoggedSession } from "./plannedVsDone";
import { SUMMARY_PENDING_REASON } from "@shared/coach";
import { asksForHelp, reportsPain } from "./checkInRules";
import { ROLES, ROLE_INFO, missingRoles, type CheckInQuestion } from "@shared/checkInForm";
import { weekStartIso } from "./logs";

/**
 * The "This week" attention queue: plain, explainable rules over each client's
 * check-ins, sessions, program and logs. No AI is involved, so it costs nothing,
 * never fails with the model, and every signal shows the data it came from.
 *
 * Everything here is pure (no database, no request); `now` is passed in.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

/** A check-in this recent is "this week's" (weekly check-ins, with a few days' slack). */
export const RECENT_CHECK_IN_DAYS = 10;
/** No check-in for this long: overdue (medium) / gone quiet (high). */
export const OVERDUE_DAYS = 8;
export const QUIET_DAYS = 14;
/** A new client with no check-in yet: nudge after 5 days, high after 10 (same as the roster status). */
export const FIRST_CHECK_IN_NUDGE_DAYS = 5;
export const FIRST_CHECK_IN_LATE_DAYS = 10;
/** Below this share of planned sessions counts as missed sessions (same as the check-in flag rule). */
export const ADHERENCE_THRESHOLD = 0.7;
/** Trends look at check-ins from the last six weeks. */
export const TREND_WINDOW_DAYS = 42;
export const PROGRAM_STALE_WEEKS = 6;
/** A client who used to log and then stopped: between these many days since their last entry. */
export const LOGGING_STOPPED_DAYS = 14;
export const LOGGING_FORGOTTEN_DAYS = 60;

const SEVERITY_SCORE: Record<SignalSeverity, number> = { high: 10, medium: 4, low: 1 };
const SEVERITY_RANK: Record<SignalSeverity, number> = { high: 0, medium: 1, low: 2 };

/** Order used to pick the suggested action when signals tie on severity. */
const ACTION_PRIORITY: SignalCode[] = [
  "pain",
  "no_first_checkin",
  "gone_quiet",
  "missed_streak",
  "low_adherence",
  "low_recovery",
  "ai_flag",
  "adherence_dropping",
  "help_request",
  "energy_dropping",
  "unread_checkin",
  "no_program",
  "program_stale",
  "logging_stopped",
];
ACTION_PRIORITY.splice(ACTION_PRIORITY.indexOf("low_adherence") + 1, 0, "planned_missed");

export type AttentionCheckIn = {
  id: number;
  submittedAt: Date;
  answers: CheckInAnswers;
  flag: CheckInFlag;
  flagReason: string;
  isRead: boolean;
};

export type AttentionClientInput = {
  id: number;
  name: string;
  isSample: boolean;
  checkInToken: string;
  phone: string | null;
  daysPerWeek: number;
  /** When the client was added (startedOn). */
  addedAt: Date;
  /** Only the sample roster stores a missed streak. */
  missedCheckIns: number;
  /** Newest first. */
  checkIns: AttentionCheckIn[];
  /** Last update of the client's assigned program, or null when none is assigned. */
  assignedProgramUpdatedAt: Date | null;
  /** The assigned program's days and when it was created, for planned vs done. */
  assignedProgram: { days: ProgramDay[]; assignedAt: Date } | null;
  /** Lifts logged in the last five weeks or so (planned vs done, and whether they log at all). */
  recentLifts: LoggedLift[];
  /** Sessions the coach logged for the client in the same window. */
  recentSessions: LoggedSession[];
  /** Most recent day the client logged anything (YYYY-MM-DD), or null. */
  lastLoggedOn: string | null;
};

export type AttentionActionInput = {
  id: number;
  clientId: number;
  outcome: AttentionOutcome;
  note: string | null;
  createdAt: Date;
};

/* ------------------------------------------------------------------ dates */

export { weekStartIso };

function daysBetween(from: Date, now: Date): number {
  return Math.max(0, Math.floor((now.getTime() - from.getTime()) / DAY_MS));
}

function daysSinceIsoDay(iso: string, now: Date): number {
  const [year, month, day] = iso.split("-").map(Number);
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.max(0, Math.round((startOfToday.getTime() - new Date(year, month - 1, day).getTime()) / DAY_MS));
}

function ago(days: number): string {
  if (days === 0) return "today";
  if (days === 1) return "yesterday";
  return `${days} days ago`;
}

/* ------------------------------------------------------------------ text */

/** The client's own words, tidied and shortened for a one-line quote. */
export function quote(text: string, max = 90): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean;
}

/** True when the client's text already ends with . ! or ? (so we don't add another). */
function endsSentence(text: string | undefined): boolean {
  return /[.!?…]$/.test(quote(text ?? ""));
}

function firstNameOf(name: string): string {
  return name.trim().split(/\s+/)[0] || name;
}

/* --------------------------------------------------------------- signals */

/** Every reason this client needs the coach right now, with the evidence. Empty = nothing to do. */
export function clientSignals(client: AttentionClientInput, now = new Date()): AttentionSignal[] {
  const signals: AttentionSignal[] = [];
  const added = daysBetween(client.addedAt, now);
  const latest = client.checkIns[0];

  if (!latest) {
    if (added >= FIRST_CHECK_IN_NUDGE_DAYS) {
      signals.push({
        code: "no_first_checkin",
        severity: added >= FIRST_CHECK_IN_LATE_DAYS ? "high" : "medium",
        title: "No check-in yet",
        evidence: `Added ${ago(added)} and hasn't sent a check-in`,
      });
    }
  } else {
    const since = daysBetween(latest.submittedAt, now);
    if (since >= OVERDUE_DAYS) {
      signals.push({
        code: "gone_quiet",
        severity: since >= QUIET_DAYS ? "high" : "medium",
        title: since >= QUIET_DAYS ? "Gone quiet" : "Check-in overdue",
        evidence: `Last check-in ${ago(since)}`,
      });
    } else if (client.missedCheckIns >= 3) {
      signals.push({
        code: "missed_streak",
        severity: "high",
        title: "Missing check-ins",
        evidence: `Missed ${client.missedCheckIns} weekly check-ins in a row`,
      });
    }
    if (since <= RECENT_CHECK_IN_DAYS) signals.push(...latestCheckInSignals(client, latest, now));
  }

  signals.push(...programAndLogSignals(client, added, now));

  // The program against the client's own logs. Only for clients who log, and
  // not when the check-in already reported missed sessions.
  const progress = plannedVsDone(client.assignedProgram, client.recentLifts, now, client.recentSessions);
  const last = progress?.lastWeek;
  const loggedBefore =
    client.recentLifts.some(lift => last && lift.loggedOn < last.weekStart) ||
    client.recentSessions.some(session => last && session.performedOn < last.weekStart);
  if (last && loggedBefore && last.planned > 0 && last.done / last.planned < ADHERENCE_THRESHOLD && !signals.some(signal => signal.code === "low_adherence")) {
    const missed = last.days.filter(day => day.status === "missed").map(day => day.label);
    signals.push({
      code: "planned_missed",
      severity: "medium",
      title: "Missed program days",
      evidence: `Logged ${last.done} of ${last.planned} program days last week` + (missed.length ? `; missed ${missed.slice(0, 3).join(", ")}` : ""),
    });
  }
  return signals.sort(
    (a, b) =>
      SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] ||
      ACTION_PRIORITY.indexOf(a.code) - ACTION_PRIORITY.indexOf(b.code)
  );
}

function latestCheckInSignals(
  client: AttentionClientInput,
  latest: AttentionCheckIn,
  now: Date
): AttentionSignal[] {
  const signals: AttentionSignal[] = [];
  const when = `check-in ${ago(daysBetween(latest.submittedAt, now))}`;
  const { answers } = latest;
  const checkInId = latest.id;

  if (reportsPain(answers.pain)) {
    signals.push({
      code: "pain",
      severity: "high",
      title: "Reported pain or a niggle",
      evidence: `“${quote(answers.pain ?? "")}” (${when})`,
      checkInId,
    });
  }

  // Each check runs only when the coach's form asked its question.
  const lowEnergy = answers.energy !== undefined && answers.energy <= 2;
  const lowSleep = answers.sleep !== undefined && answers.sleep <= 2;
  if (lowEnergy || lowSleep) {
    const scores = [
      answers.energy !== undefined ? `Energy ${answers.energy}/5` : null,
      answers.sleep !== undefined ? `sleep ${answers.sleep}/5` : null,
    ].filter(Boolean);
    signals.push({
      code: "low_recovery",
      severity: "medium",
      title: lowEnergy && lowSleep ? "Low energy and poor sleep" : lowEnergy ? "Low energy" : "Poor sleep",
      evidence: `${scores.join(", ").replace(/^sleep/, "Sleep")} (${when})`,
      checkInId,
    });
  }

  const planned = client.daysPerWeek;
  const done = Number(answers.sessionsCompleted);
  const trend = recentTrend(client, now);
  const sessionTrend = trend?.fallingSessions ?? null;
  if (planned > 0 && Number.isFinite(done) && done / planned < ADHERENCE_THRESHOLD) {
    signals.push({
      code: "low_adherence",
      severity: done === 0 ? "high" : "medium",
      title: done === 0 ? "No sessions done" : "Missed sessions",
      evidence:
        `${done} of ${planned} planned sessions (${when})` +
        (sessionTrend ? `; down from ${sessionTrend[0]} → ${sessionTrend[1]} → ${sessionTrend[2]}` : ""),
      checkInId,
    });
  } else if (sessionTrend) {
    signals.push({
      code: "adherence_dropping",
      severity: "medium",
      title: "Sessions dropping",
      evidence: `${sessionTrend[0]} → ${sessionTrend[1]} → ${sessionTrend[2]} sessions over the last 3 check-ins`,
      checkInId,
    });
  }

  if (trend?.energy && !signals.some(signal => signal.code === "low_recovery")) {
    const [first, second, third] = trend.energy;
    if (first - third >= 2 && first >= second && second >= third) {
      signals.push({
        code: "energy_dropping",
        severity: "low",
        title: "Energy trending down",
        evidence: `Energy ${first} → ${second} → ${third}/5 over the last 3 check-ins`,
        checkInId,
      });
    }
  }

  // The AI (or a rule) flagged something the signals above don't already explain.
  const explained = signals.some(signal => ["pain", "low_recovery", "low_adherence"].includes(signal.code));
  const reason = latest.flagReason.trim();
  if (latest.flag === "attention" && !explained && reason && reason !== SUMMARY_PENDING_REASON) {
    signals.push({ code: "ai_flag", severity: "medium", title: "Check-in flagged", evidence: `${quote(reason, 140)} (${when})`, checkInId });
  }

  if (asksForHelp(answers.helpRequest)) {
    signals.push({
      code: "help_request",
      severity: "low",
      title: "Asked for help",
      evidence: `“${quote(answers.helpRequest ?? "")}”`,
      checkInId,
    });
  }

  if (!latest.isRead) {
    signals.push({ code: "unread_checkin", severity: "low", title: "Check-in not read yet", evidence: `Sent ${ago(daysBetween(latest.submittedAt, now))}`, checkInId });
  }
  return signals;
}

/**
 * Sessions and energy from the three newest check-ins in the trend window,
 * oldest first. `fallingSessions` is set only when sessions fell every week and
 * by at least two overall: one bad week after a steady run is the adherence
 * signal's job, not a trend.
 */
function recentTrend(
  client: AttentionClientInput,
  now: Date
): { fallingSessions: number[] | null; energy: number[] | null } | null {
  const window = client.checkIns.filter(checkIn => daysBetween(checkIn.submittedAt, now) <= TREND_WINDOW_DAYS).slice(0, 3);
  if (window.length < 3) return null;
  const oldestFirst = [...window].reverse();
  // Each trend needs that answer in all three check-ins (a removed question leaves gaps).
  const sessions = oldestFirst.map(checkIn => Number(checkIn.answers.sessionsCompleted));
  const energy = oldestFirst.map(checkIn => Number(checkIn.answers.energy));
  const falling =
    sessions.every(Number.isFinite) && sessions[0] > sessions[1] && sessions[1] > sessions[2] && sessions[0] - sessions[2] >= 2;
  return { fallingSessions: falling ? sessions : null, energy: energy.every(Number.isFinite) ? energy : null };
}

/**
 * Checks that couldn't run on the client's latest check-in (within the last
 * RECENT_CHECK_IN_DAYS) because it didn't answer that standard question:
 * removed from the coach's form, or left blank. Shown as "Not enough data".
 */
export function notEnoughData(client: AttentionClientInput, now = new Date()): string[] {
  const latest = client.checkIns[0];
  if (!latest || daysBetween(latest.submittedAt, now) > RECENT_CHECK_IN_DAYS) return [];
  return ROLES.filter(role => latest.answers[role] === undefined).map(role => ROLE_INFO[role].check);
}

function programAndLogSignals(client: AttentionClientInput, added: number, now: Date): AttentionSignal[] {
  const signals: AttentionSignal[] = [];
  if (!client.assignedProgramUpdatedAt) {
    signals.push({
      code: "no_program",
      severity: "low",
      title: "No program assigned",
      evidence: `No program assigned in CoachOS since they were added ${ago(added)}`,
    });
  } else {
    const weeks = Math.floor(daysBetween(client.assignedProgramUpdatedAt, now) / 7);
    if (weeks >= PROGRAM_STALE_WEEKS) {
      signals.push({
        code: "program_stale",
        severity: "low",
        title: `Same program for ${weeks} weeks`,
        evidence: `Assigned program last changed ${weeks} weeks ago`,
      });
    }
  }

  if (client.lastLoggedOn) {
    const days = daysSinceIsoDay(client.lastLoggedOn, now);
    if (days >= LOGGING_STOPPED_DAYS && days <= LOGGING_FORGOTTEN_DAYS) {
      signals.push({ code: "logging_stopped", severity: "low", title: "Stopped logging training", evidence: `Last training log ${ago(days)}` });
    }
  }
  return signals;
}

/* ------------------------------------------------------- action + message */

const ACTIONS: Record<SignalCode, SuggestedAction> = {
  pain: { kind: "message", label: "Ask how it feels and adjust this week's sessions around it" },
  no_first_checkin: { kind: "resend_checkin", label: "Resend their check-in link with a short personal note" },
  gone_quiet: { kind: "message", label: "Reach out personally with a short, no-pressure message" },
  missed_streak: { kind: "message", label: "Reach out personally with a short, no-pressure message" },
  low_adherence: { kind: "message", label: "Ask what got in the way and agree a realistic week" },
  adherence_dropping: { kind: "message", label: "Ask what's changed and agree a realistic week" },
  low_recovery: { kind: "message", label: "Check in on sleep and stress; consider a lighter week" },
  energy_dropping: { kind: "message", label: "Check in on sleep and stress before it slides further" },
  ai_flag: { kind: "read_checkin", label: "Read their check-in and reply" },
  help_request: { kind: "message", label: "Answer their question" },
  unread_checkin: { kind: "read_checkin", label: "Read their check-in and reply" },
  no_program: { kind: "build_program", label: "Build and assign their first program" },
  program_stale: { kind: "review_program", label: "Review their program: time for a new block?" },
  logging_stopped: { kind: "message", label: "Nudge them to log this week's sessions" },
  planned_missed: { kind: "message", label: "Ask what got in the way and agree a realistic week" },
};

/**
 * Placeholders the browser fills in with the client's real links (the server
 * doesn't know which address the coach uses to reach the app).
 */
export const CHECK_IN_LINK_PLACEHOLDER = "{checkInLink}";
export const LOG_LINK_PLACEHOLDER = "{logLink}";

function messageFor(signal: AttentionSignal | undefined, client: AttentionClientInput, now: Date): string {
  const name = firstNameOf(client.name);
  const answers = client.checkIns[0]?.answers;
  switch (signal?.code) {
    case "pain":
      return (
        `Hi ${name}, thanks for your check-in. You mentioned “${quote(answers?.pain ?? "")}”${endsSentence(answers?.pain) ? "" : "."} How is it feeling today? ` +
        `I'll adjust this week's sessions around it. If it's sharp or getting worse, please get it checked by a physio or doctor.`
      );
    case "no_first_checkin":
      return `Hi ${name}, quick one: here's your weekly check-in. It takes about two minutes and helps me plan your next week. ${CHECK_IN_LINK_PLACEHOLDER}`;
    case "gone_quiet":
    case "missed_streak":
      return `Hi ${name}, haven't heard from you in a bit. How are things going? No pressure, just checking in. When you have two minutes: ${CHECK_IN_LINK_PLACEHOLDER}`;
    case "low_adherence":
      return (
        `Hi ${name}, thanks for checking in. I saw you got ${answers?.sessionsCompleted ?? 0} of ${client.daysPerWeek} sessions in. ` +
        `What got in the way? If it helps, we can plan a shorter week so it fits around everything else.`
      );
    case "adherence_dropping":
      return `Hi ${name}, I've noticed fewer sessions over the last few weeks. Has something changed? Let's set up next week so it fits your schedule.`;
    case "low_recovery":
    case "energy_dropping":
      return `Hi ${name}, thanks for your check-in. Energy and sleep look like they've been tough lately. How are things outside training? We can make this week a bit lighter if that would help.`;
    case "help_request":
      return `Hi ${name}, you asked about “${quote(answers?.helpRequest ?? "")}”. Here's what I'd suggest: `;
    case "no_program":
      return `Hi ${name}, I'm putting your program together now and will send it over this week.`;
    case "program_stale":
      return `Hi ${name}, you've been on this program for a while, nice work sticking with it. I'm planning your next block: anything you'd like more or less of?`;
    case "planned_missed": {
      const last = plannedVsDone(client.assignedProgram, client.recentLifts, now, client.recentSessions)?.lastWeek;
      return (
        `Hi ${name}, I saw ${last?.done ?? 0} of ${last?.planned ?? client.daysPerWeek} program sessions logged last week. ` +
        `What got in the way? We can set this week up so it fits around everything else.`
      );
    }
    case "logging_stopped":
      return `Hi ${name}, quick reminder to log your sessions this week so I can track your progress: ${LOG_LINK_PLACEHOLDER}`;
    default:
      return `Hi ${name}, thanks for your check-in this week. `;
  }
}

/* ------------------------------------------------------------------ queue */

function tierFor(signals: AttentionSignal[]): AttentionTier {
  if (signals.some(signal => signal.severity === "high")) return "urgent";
  if (signals.some(signal => signal.severity === "medium")) return "this_week";
  return "if_time";
}

export function buildAttentionItem(client: AttentionClientInput, now = new Date()): AttentionItem {
  const signals = clientSignals(client, now);
  const lead = signals[0];
  return {
    clientId: client.id,
    clientName: client.name,
    isSample: client.isSample,
    checkInToken: client.checkInToken,
    phone: client.phone,
    checkInOverdue: signals.some(signal => ["no_first_checkin", "gone_quiet", "missed_streak"].includes(signal.code)),
    plannedVsDone: plannedVsDone(client.assignedProgram, client.recentLifts, now, client.recentSessions),
    notEnoughData: notEnoughData(client, now),
    tier: tierFor(signals),
    score: signals.reduce((total, signal) => total + SEVERITY_SCORE[signal.severity], 0),
    signals,
    action: lead ? ACTIONS[lead.code] : { kind: "message", label: "Nothing pressing: a quick hello is enough" },
    messageDraft: messageFor(lead, client, now),
    latestCheckInId: client.checkIns[0]?.id ?? null,
    resolution: null,
    reopenedByNewCheckIn: false,
  };
}

/**
 * This week's queue. A client the coach has handled this week (done, next week
 * or not needed) moves to `handled`, unless a newer check-in has arrived since,
 * which reopens them. Actions from earlier weeks don't count: every Monday the
 * queue starts again from the data.
 */
export function buildWeeklyQueue(
  roster: AttentionClientInput[],
  actionsThisWeek: AttentionActionInput[],
  now = new Date(),
  /** The coach's current check-in form, to say which checks it can't feed. */
  questions?: CheckInQuestion[]
): WeeklyQueue {
  const latestAction = new Map<number, AttentionActionInput>();
  for (const action of actionsThisWeek) {
    const current = latestAction.get(action.clientId);
    if (!current || action.createdAt > current.createdAt || (action.createdAt.getTime() === current.createdAt.getTime() && action.id > current.id)) {
      latestAction.set(action.clientId, action);
    }
  }

  const open: AttentionItem[] = [];
  const handled: AttentionItem[] = [];
  let clearCount = 0;

  for (const client of roster) {
    const item = buildAttentionItem(client, now);
    const action = latestAction.get(client.id);
    const newestCheckIn = client.checkIns[0]?.submittedAt;
    const reopened = Boolean(action && newestCheckIn && newestCheckIn > action.createdAt && item.signals.length > 0);

    if (action && !reopened) {
      handled.push({
        ...item,
        resolution: { id: action.id, outcome: action.outcome, note: action.note, at: action.createdAt.toISOString() },
      });
    } else if (item.signals.length > 0) {
      open.push({ ...item, reopenedByNewCheckIn: reopened });
    } else {
      clearCount += 1;
    }
  }

  open.sort((a, b) => b.score - a.score || a.clientName.localeCompare(b.clientName));
  handled.sort((a, b) => (b.resolution?.at ?? "").localeCompare(a.resolution?.at ?? ""));

  return {
    weekStart: weekStartIso(now),
    generatedAt: now.toISOString(),
    totalClients: roster.length,
    clearCount,
    formMissing: questions ? missingRoles(questions).map(role => ({ check: ROLE_INFO[role].check, feeds: ROLE_INFO[role].feeds })) : [],
    open,
    handled,
  };
}

/** Signals that mean the client may be drifting away, not just having a hard week. */
const DRIFTING: SignalCode[] = ["gone_quiet", "no_first_checkin", "missed_streak"];

/**
 * The client's status on the Clients page, from the same signals as "This
 * week", so both pages always agree: at risk when they're drifting away,
 * needs attention for any other high or medium signal, otherwise null (on
 * track). The reason is the most important signal, in words.
 */
export function statusFromSignals(signals: AttentionSignal[]): { status: "at_risk" | "needs_attention"; reason: string } | null {
  const top = signals.find(signal => signal.severity !== "low");
  if (!top) return null;
  const status = top.severity === "high" && DRIFTING.includes(top.code) ? "at_risk" : "needs_attention";
  const reason = `${top.title}: ${top.evidence}`;
  return { status, reason: reason.length > 140 ? `${reason.slice(0, 139).trimEnd()}…` : reason };
}

