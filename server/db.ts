import { and, desc, eq, gt, gte, inArray, isNull, lt, lte, or, sql } from "drizzle-orm";
import { nanoid } from "nanoid";
import { drizzle, type MySql2Database } from "drizzle-orm/mysql2";
import mysql from "mysql2/promise";
import { SESSION_TIME_ZONE_SQL, dbConnectionOptions } from "./_core/dbConnection";
import {
  aiCoachUsage,
  aiUsage,
  attentionActions,
  checkInForms,
  bodyweightLogs,
  checkIns,
  clients,
  coachNotes,
  coaches,
  betaInvites,
  feedback,
  liftLogs,
  programs,
  programTemplates,
  passwordResets,
  betaSignups,
  coachLogos,
  progressPhotos,
  revokedSessions,
  workoutSessions,
  type BodyweightLogRow,
  type ProgressPhotoRow,
  type LiftLogRow,
  type CheckInRow,
  type ClientRow,
  type BetaInviteRow,
  type Coach,
  type ProgramRow,
  toDateOnly,
} from "../drizzle/schema";
import type { AttentionHistoryEntry, AttentionOutcome } from "@shared/attention";
import { DEFAULT_QUESTIONS, type CheckInQuestion } from "@shared/checkInForm";
import {
  FIRST_CHECK_IN_NUDGE_DAYS,
  OVERDUE_DAYS,
  clientSignals,
  statusFromSignals,
  type AttentionActionInput,
  type AttentionClientInput,
} from "./attention";
import { plannedVsDone } from "./plannedVsDone";
import { logoDataUrl } from "./coachLogo";
import type {
  BodyweightLog,
  LiftLog,
  CheckInAnswers,
  CheckInFlag,
  CheckInRecord,
  ClientDetail,
  ClientStatus,
  ClientSummary,
  ProgramDay,
  ProgramStatus,
  ProgramTemplate,
  SavedProgram,
} from "@shared/coach";
import { isSummaryPending } from "@shared/coach";
import { sameAnswers } from "./checkInRules";
import {
  buildProgressFromLogs,
  isWithinEditWindow,
  sameExercise,
  shiftIsoDays,
  todayIso,
  type BodyweightInput,
  type LiftInput,
} from "./logs";

/** How much self-logged history the coach's client profile loads. */
const COACH_LOG_HISTORY_DAYS = 180;

let _db: MySql2Database | null = null;

export async function getDb() {
  if (!_db && process.env.DATABASE_URL) {
    try {
      const pool = mysql.createPool(dbConnectionOptions(process.env.DATABASE_URL));
      // Queued ahead of anything else sent on the new connection (see dbConnection.ts).
      pool.on("connection", connection => {
        connection.query(SESSION_TIME_ZONE_SQL, (error: Error | null) => {
          if (error) console.error("[Database] Could not set the session time zone:", error.message);
        });
      });
      _db = drizzle(pool);
    } catch (error) {
      console.warn("[Database] Failed to connect:", error);
      _db = null;
    }
  }
  return _db;
}

/** Health check: true only if the database answers a trivial query in time. */
export async function pingDb(timeoutMs = 3000): Promise<boolean> {
  const db = await getDb();
  if (!db) return false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("Database ping timed out")), timeoutMs);
    });
    await Promise.race([db.execute(sql`select 1`), timeout]);
    return true;
  } catch (error) {
    console.error("[Health] Database check failed:", error instanceof Error ? error.message : error);
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function requireDb() {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  return db;
}

const DAY_MS = 1000 * 60 * 60 * 24;

function daysSince(date: Date | null | undefined): number | null {
  if (!date) return null;
  return Math.max(0, Math.floor((Date.now() - new Date(date).getTime()) / DAY_MS));
}

/* ------------------------------------------------------------------ coaches */

export async function getCoachById(id: number): Promise<Coach | undefined> {
  const db = await getDb();
  if (!db) return undefined;
  const rows = await db.select().from(coaches).where(eq(coaches.id, id)).limit(1);
  return rows[0];
}

export async function getCoachByEmail(email: string): Promise<Coach | undefined> {
  const db = await getDb();
  if (!db) return undefined;
  const rows = await db
    .select()
    .from(coaches)
    .where(eq(coaches.email, email.trim().toLowerCase()))
    .limit(1);
  return rows[0];
}

export async function createCoach(input: {
  email: string;
  name: string;
  passwordHash: string;
  isAdmin?: boolean;
  isDemo?: boolean;
}): Promise<Coach> {
  const db = await requireDb();
  const [result] = await db
    .insert(coaches)
    .values({
      email: input.email.trim().toLowerCase(),
      name: input.name.trim(),
      passwordHash: input.passwordHash,
      isAdmin: input.isAdmin ?? false,
      isDemo: input.isDemo ?? false,
    })
    .$returningId();
  const coach = await getCoachById(result.id);
  if (!coach) throw new Error("Could not create the coach account");
  return coach;
}

/** Ends every session started before `cutoff` (and optionally sets a new password hash). */
export async function endCoachSessions(id: number, cutoff: Date, passwordHash?: string): Promise<void> {
  const db = await requireDb();
  await db
    .update(coaches)
    .set(passwordHash ? { sessionsValidAfter: cutoff, passwordHash } : { sessionsValidAfter: cutoff })
    .where(eq(coaches.id, id));
}

/** Founder view of coach accounts: no password hashes. */
export async function listCoachesForAdmin() {
  const db = await requireDb();
  return db
    .select({
      id: coaches.id,
      name: coaches.name,
      email: coaches.email,
      isAdmin: coaches.isAdmin,
      createdAt: coaches.createdAt,
      lastSignedIn: coaches.lastSignedIn,
    })
    .from(coaches)
    .where(eq(coaches.isDemo, false))
    .orderBy(coaches.name);
}

/** Ends one session (from "Log out") and clears entries whose tokens have expired anyway. */
export async function revokeSession(sid: string, expiresAt: Date): Promise<void> {
  const db = await requireDb();
  await db.delete(revokedSessions).where(lt(revokedSessions.expiresAt, new Date()));
  await db.insert(revokedSessions).values({ sid, expiresAt }).onDuplicateKeyUpdate({ set: { expiresAt } });
}

export async function isSessionRevoked(sid: string): Promise<boolean> {
  const db = await requireDb();
  const rows = await db.select({ sid: revokedSessions.sid }).from(revokedSessions).where(eq(revokedSessions.sid, sid)).limit(1);
  return rows.length > 0;
}

export async function touchCoachLogin(id: number): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.update(coaches).set({ lastSignedIn: new Date() }).where(eq(coaches.id, id));
}

/* ------------------------------------------------------------- beta invites */

export async function consumeBetaInvite(code: string): Promise<BetaInviteRow | undefined> {
  const db = await requireDb();
  const normalized = code.trim().toUpperCase();
  const now = new Date();
  const result = await db
    .update(betaInvites)
    .set({ uses: sql`${betaInvites.uses} + 1`, lastUsedAt: now })
    .where(
      and(
        eq(betaInvites.code, normalized),
        lt(betaInvites.uses, betaInvites.maxUses),
        isNull(betaInvites.revokedAt),
        or(isNull(betaInvites.expiresAt), gt(betaInvites.expiresAt, now))
      )
    );
  if (result[0].affectedRows !== 1) return undefined;
  const rows = await db.select().from(betaInvites).where(eq(betaInvites.code, normalized)).limit(1);
  return rows[0];
}

/** Gives back one use of an invite (when an account couldn't be created after all). */
export async function releaseBetaInvite(code: string): Promise<void> {
  const db = await requireDb();
  await db
    .update(betaInvites)
    .set({ uses: sql`greatest(${betaInvites.uses} - 1, 0)` })
    .where(eq(betaInvites.code, code.trim().toUpperCase()));
}

export async function createBetaInvite(input: {
  code: string;
  label: string;
  maxUses?: number;
  expiresAt?: Date | null;
}): Promise<BetaInviteRow> {
  const db = await requireDb();
  const code = input.code.trim().toUpperCase();
  await db.insert(betaInvites).values({
    code,
    label: input.label.trim(),
    maxUses: input.maxUses ?? 1,
    expiresAt: input.expiresAt ?? null,
  });
  const rows = await db.select().from(betaInvites).where(eq(betaInvites.code, code)).limit(1);
  if (!rows[0]) throw new Error("Could not create beta invite");
  return rows[0];
}

export async function listBetaInvites(): Promise<BetaInviteRow[]> {
  const db = await requireDb();
  return db.select().from(betaInvites).orderBy(desc(betaInvites.createdAt));
}

export async function revokeBetaInvite(code: string): Promise<boolean> {
  const db = await requireDb();
  const result = await db
    .update(betaInvites)
    .set({ revokedAt: new Date() })
    .where(and(eq(betaInvites.code, code.trim().toUpperCase()), isNull(betaInvites.revokedAt)));
  return result[0].affectedRows === 1;
}

export async function createFeedback(input: {
  coachId: number;
  page: string;
  message: string;
  rating: number | null;
  device: string;
}): Promise<number> {
  const db = await requireDb();
  const [result] = await db.insert(feedback).values(input).$returningId();
  return result.id;
}

export async function listFeedback() {
  const db = await requireDb();
  return db
    .select({
      id: feedback.id,
      coachId: feedback.coachId,
      coachEmail: coaches.email,
      coachName: coaches.name,
      page: feedback.page,
      message: feedback.message,
      rating: feedback.rating,
      device: feedback.device,
      createdAt: feedback.createdAt,
    })
    .from(feedback)
    .innerJoin(coaches, eq(coaches.id, feedback.coachId))
    .orderBy(desc(feedback.createdAt));
}

/* ------------------------------------------------------------------ clients */

/**
 * Client status is derived from real signals (last check-in, consecutive missed
 * check-ins, adherence) so the dashboard alert panel reflects the roster rather
 * than a stored label.
 */
export function deriveStatus(input: {
  lastCheckInAt: Date | null;
  missedCheckIns: number;
  latestFlag: CheckInFlag | null;
  sessionsPlanned: number;
  sessionsCompleted: number;
  /** When the client was added (startedOn). A client who has never checked in is judged from this day. */
  addedAt?: Date | null;
}): { status: ClientStatus; reason: string } {
  const since = daysSince(input.lastCheckInAt);
  const adherence =
    input.sessionsPlanned > 0 ? input.sessionsCompleted / input.sessionsPlanned : 1;

  if (since === null) {
    // Same 5- and 10-day thresholds as everyone else, counted from the day the
    // client was added, so a client added a minute ago isn't "at risk".
    const added = daysSince(input.addedAt);
    if (added === null || added >= 10) {
      return {
        status: "at_risk",
        reason: added === null ? "Never submitted a check-in" : `No check-in since being added ${added} days ago`,
      };
    }
    if (added >= 5) {
      return { status: "needs_attention", reason: `No first check-in yet (added ${added} days ago)` };
    }
    return { status: "on_track", reason: "New client — waiting for their first check-in" };
  }
  if (since >= 10) {
    return { status: "at_risk", reason: `Gone quiet — no check-in for ${since} days` };
  }
  // Only the sample roster stores a missed streak; for real clients the
  // day-based rules above already cover three missed weekly check-ins.
  if (input.missedCheckIns >= 3) {
    return {
      status: "at_risk",
      reason: `Missed ${input.missedCheckIns} weekly check-ins in a row`,
    };
  }
  if (since >= 5) {
    return { status: "needs_attention", reason: `No check-in for ${since} days` };
  }
  if (input.latestFlag === "attention") {
    return { status: "needs_attention", reason: "Latest check-in was flagged" };
  }
  if (adherence < 0.7) {
    return {
      status: "needs_attention",
      reason: `Only ${Math.round(adherence * 100)}% of sessions completed`,
    };
  }
  return { status: "on_track", reason: `Checked in ${since === 0 ? "today" : `${since}d ago`}` };
}

type ClientAggregates = {
  lastCheckInAt: Date | null;
  latestFlag: CheckInFlag | null;
  /** Sessions the client reported in their most recent check-in. */
  latestSessionsCompleted: number | null;
  unread: number;
};

/**
 * Weekly sessions done vs planned. Once a client has checked in, their latest
 * reported sessions count against their current days per week; before that,
 * the stored roster figures are used. Check-ins never update those stored
 * figures, so relying on them alone pinned every real client at 0%.
 */
export function weeklySessions(
  row: Pick<ClientRow, "daysPerWeek" | "sessionsPlanned" | "sessionsCompleted">,
  latestSessionsCompleted: number | null
): { planned: number; completed: number; adherencePct: number } {
  const planned = latestSessionsCompleted === null ? row.sessionsPlanned : row.daysPerWeek;
  const completed = latestSessionsCompleted ?? row.sessionsCompleted;
  const adherencePct = planned > 0 ? Math.min(100, Math.round((completed / planned) * 100)) : 100;
  return { planned, completed, adherencePct };
}

async function loadAggregates(clientIds: number[]): Promise<Map<number, ClientAggregates>> {
  const map = new Map<number, ClientAggregates>();
  for (const id of clientIds) {
    map.set(id, { lastCheckInAt: null, latestFlag: null, latestSessionsCompleted: null, unread: 0 });
  }
  if (clientIds.length === 0) return map;

  const db = await requireDb();
  const rows = await db
    .select()
    .from(checkIns)
    .where(inArray(checkIns.clientId, clientIds))
    .orderBy(desc(checkIns.submittedAt));

  for (const row of rows) {
    const entry = map.get(row.clientId);
    if (!entry) continue;
    if (!entry.lastCheckInAt) {
      entry.lastCheckInAt = row.submittedAt;
      entry.latestFlag = row.flag;
      const reported = Number(row.answers?.sessionsCompleted);
      entry.latestSessionsCompleted = Number.isFinite(reported) ? reported : null;
    }
    if (!row.isRead) entry.unread += 1;
  }
  return map;
}

function toSummary(row: ClientRow, agg: ClientAggregates): ClientSummary {
  const sessions = weeklySessions(row, agg.latestSessionsCompleted);
  const { status, reason } = deriveStatus({
    lastCheckInAt: agg.lastCheckInAt,
    missedCheckIns: row.missedCheckIns,
    latestFlag: agg.latestFlag,
    sessionsPlanned: sessions.planned,
    sessionsCompleted: sessions.completed,
    addedAt: row.startedOn,
  });
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    goal: row.goal,
    experienceLevel: row.experienceLevel,
    daysPerWeek: row.daysPerWeek,
    status,
    statusReason: reason,
    focusLift: row.focusLift,
    currentWeightKg: row.currentWeightKg,
    lastCheckInAt: agg.lastCheckInAt ? new Date(agg.lastCheckInAt).toISOString() : null,
    daysSinceCheckIn: daysSince(agg.lastCheckInAt),
    weeklyAdherence: sessions.adherencePct,
    missedCheckIns: row.missedCheckIns,
    unreadCheckIns: agg.unread,
    lastCheckInFlag: agg.latestFlag,
    isSample: row.isSample,
  };
}

export async function listClients(coachId: number): Promise<ClientSummary[]> {
  const db = await requireDb();
  const rows = await db
    .select()
    .from(clients)
    .where(eq(clients.coachId, coachId))
    .orderBy(clients.name);
  const [aggregates, roster] = await Promise.all([loadAggregates(rows.map(r => r.id)), getAttentionRoster(coachId)]);
  return rows.map(row => withQueueStatus(toSummary(row, aggregates.get(row.id)!), roster.find(entry => entry.id === row.id)));
}

/**
 * Uses the This week signals for the status and its reason, so the Clients
 * page and This week never disagree. A client with nothing pressing stays on
 * track, with the plain "checked in 3d ago" reason.
 */
function withQueueStatus(summary: ClientSummary, entry: AttentionClientInput | undefined): ClientSummary {
  if (!entry) return summary;
  const queued = statusFromSignals(clientSignals(entry));
  if (queued) return { ...summary, status: queued.status, statusReason: queued.reason };
  return summary.status === "on_track" ? summary : { ...summary, status: "on_track", statusReason: onTrackReason(summary) };
}

function onTrackReason(summary: ClientSummary): string {
  if (summary.daysSinceCheckIn === null) return "New client: waiting for their first check-in";
  return `Checked in ${summary.daysSinceCheckIn === 0 ? "today" : `${summary.daysSinceCheckIn}d ago`}`;
}

/** Ownership check shared by every client-scoped procedure. */
export async function getClientRow(
  coachId: number,
  clientId: number
): Promise<ClientRow | undefined> {
  const db = await requireDb();
  const rows = await db
    .select()
    .from(clients)
    .where(and(eq(clients.id, clientId), eq(clients.coachId, coachId)))
    .limit(1);
  return rows[0];
}

function toCheckInRecord(row: CheckInRow, clientName: string): CheckInRecord {
  return {
    id: row.id,
    clientId: row.clientId,
    clientName,
    submittedAt: new Date(row.submittedAt).toISOString(),
    answers: row.answers,
    summary: row.summary,
    summaryPending: isSummaryPending(row.summary),
    flag: row.flag,
    flagReason: row.flagReason,
    source: row.source,
    isRead: row.isRead,
  };
}

function toSavedProgram(row: ProgramRow, clientName: string): SavedProgram {
  return {
    id: row.id,
    clientId: row.clientId,
    clientName,
    title: row.title,
    summary: row.summary,
    coachNotes: row.coachNotes,
    days: row.days,
    status: row.status,
    createdAt: new Date(row.createdAt).toISOString(),
    updatedAt: new Date(row.updatedAt).toISOString(),
    shareToken: row.shareToken,
  };
}

export async function getClientDetail(
  coachId: number,
  clientId: number
): Promise<ClientDetail | null> {
  const row = await getClientRow(coachId, clientId);
  if (!row) return null;
  const db = await requireDb();

  const [checkInRows, sessionRows, noteRows, programRows] = await Promise.all([
    db
      .select()
      .from(checkIns)
      .where(eq(checkIns.clientId, clientId))
      .orderBy(desc(checkIns.submittedAt)),
    db
      .select()
      .from(workoutSessions)
      .where(eq(workoutSessions.clientId, clientId))
      .orderBy(desc(workoutSessions.performedAt), desc(workoutSessions.id))
      .limit(20),
    db.select().from(coachNotes).where(eq(coachNotes.clientId, clientId)).limit(1),
    db
      .select()
      .from(programs)
      .where(eq(programs.clientId, clientId))
      .orderBy(desc(programs.updatedAt))
      .limit(6),
  ]);

  const [aggregates, [rosterEntry]] = await Promise.all([loadAggregates([clientId]), getAttentionRoster(coachId, clientId)]);
  const summary = withQueueStatus(toSummary(row, aggregates.get(clientId)!), rosterEntry);
  const sessions = weeklySessions(row, aggregates.get(clientId)!.latestSessionsCompleted);
  const logs = await listClientLogs(clientId, shiftIsoDays(todayIso(), -COACH_LOG_HISTORY_DAYS));
  const hasLogs = logs.bodyweights.length > 0 || logs.lifts.length > 0;
  const focusLiftLog = logs.lifts.find(lift => sameExercise(lift.exercise, row.focusLift));
  const lastLoggedOn =
    [logs.bodyweights[0]?.loggedOn, logs.lifts[0]?.loggedOn].filter(Boolean).sort().pop() ?? null;
  const assigned = programRows.find(p => p.status === "assigned") ?? null;
  const draft = programRows.find(p => p.status === "draft") ?? null;

  const sinceAdded = daysSince(row.startedOn) ?? 0;
  return {
    ...summary,
    signals: rosterEntry ? clientSignals(rosterEntry) : [],
    phone: row.phone,
    checkInOverdue:
      summary.daysSinceCheckIn === null ? sinceAdded >= FIRST_CHECK_IN_NUDGE_DAYS : summary.daysSinceCheckIn >= OVERDUE_DAYS,
    plannedVsDone: assigned
      ? plannedVsDone(
          { days: assigned.days, assignedAt: new Date(assigned.createdAt) },
          logs.lifts,
          new Date(),
          sessionRows.filter(s => s.source === "coach").map(toLoggedSession)
        )
      : null,
    equipment: row.equipment,
    injuriesNotes: row.injuriesNotes,
    startWeightKg: row.startWeightKg,
    sessionsPlanned: sessions.planned,
    sessionsCompleted: sessions.completed,
    startedOn: new Date(row.startedOn).toISOString(),
    checkInToken: row.checkInToken,
    progress: hasLogs ? buildProgressFromLogs(logs.bodyweights, logs.lifts, row.focusLift) : row.progress,
    bodyweightLogs: logs.bodyweights,
    liftLogs: logs.lifts,
    lastLoggedOn,
    latestBodyweightKg: logs.bodyweights[0]?.weightKg ?? null,
    latestFocusLiftKg: focusLiftLog
      ? Math.max(
          ...logs.lifts
            .filter(lift => lift.loggedOn === focusLiftLog.loggedOn && sameExercise(lift.exercise, row.focusLift))
            .map(lift => lift.weightKg)
        )
      : null,
    sessions: sessionRows.map(s => ({
      id: s.id,
      performedAt: new Date(s.performedAt).toISOString(),
      name: s.name,
      focus: s.focus,
      volumeKg: s.volumeKg,
      status: s.status,
      source: s.source,
      programDayId: s.programDayId,
      note: s.note,
    })),
    checkIns: checkInRows.map(c => toCheckInRecord(c, row.name)),
    notes: noteRows[0]?.body ?? "",
    notesUpdatedAt: noteRows[0] ? new Date(noteRows[0].updatedAt).toISOString() : null,
    assignedProgram: assigned ? toSavedProgram(assigned, row.name) : null,
    latestDraft: draft ? toSavedProgram(draft, row.name) : null,
    isSample: row.isSample,
  };
}

export type ClientInput = {
  name: string;
  email: string;
  phone: string | null;
  goal: string;
  experienceLevel: string;
  daysPerWeek: number;
  equipment: string;
  injuriesNotes: string;
  focusLift?: string;
};

export async function createClient(coachId: number, input: ClientInput): Promise<number> {
  const db = await requireDb();
  const [result] = await db.insert(clients).values(newClientRow(coachId, input)).$returningId();
  await db.insert(coachNotes).values({ clientId: result.id, body: "" });
  return result.id;
}

/** Adds several clients at once (CSV import): all of them, or none if anything fails. */
export async function createClients(coachId: number, inputs: ClientInput[]): Promise<number> {
  const db = await requireDb();
  await db.transaction(async tx => {
    for (const input of inputs) {
      const [result] = await tx.insert(clients).values(newClientRow(coachId, input)).$returningId();
      await tx.insert(coachNotes).values({ clientId: result.id, body: "" });
    }
  });
  return inputs.length;
}

function newClientRow(coachId: number, input: ClientInput) {
  return {
    coachId,
    ...input,
    email: input.email.trim() || null,
    focusLift: input.focusLift?.trim() || "Key lift",
    startWeightKg: 0,
    currentWeightKg: 0,
    sessionsPlanned: input.daysPerWeek,
    sessionsCompleted: 0,
    missedCheckIns: 0,
    progress: [],
    checkInToken: nanoid(24),
    checkInRevokedAt: null,
    isSample: false,
  };
}

export async function updateClient(coachId: number, clientId: number, input: ClientInput): Promise<void> {
  const db = await requireDb();
  await db
    .update(clients)
    .set({ ...input, email: input.email.trim() || null, phone: input.phone || null })
    .where(and(eq(clients.id, clientId), eq(clients.coachId, coachId)));
}

export async function rotateCheckInToken(coachId: number, clientId: number): Promise<string | null> {
  const db = await requireDb();
  const client = await getClientRow(coachId, clientId);
  if (!client) return null;
  const token = nanoid(32);
  await db
    .update(clients)
    .set({ checkInToken: token, checkInRevokedAt: null })
    .where(and(eq(clients.id, clientId), eq(clients.coachId, coachId)));
  return token;
}

export async function deleteSampleClients(coachId: number): Promise<number> {
  const db = await requireDb();
  const rows = await db.select({ id: clients.id }).from(clients).where(and(eq(clients.coachId, coachId), eq(clients.isSample, true)));
  const ids = rows.map(row => row.id);
  await db.delete(programTemplates).where(and(eq(programTemplates.coachId, coachId), eq(programTemplates.isSample, true)));
  if (ids.length === 0) return 0;
  // All or nothing, like deleting a client. Photo files are removed afterwards
  // by processPhotoDeletions (photoService.ts); the rows mark what to remove.
  await db.transaction(async tx => deleteClientsData(tx, ids));
  return ids.length;
}

/** What anyone holding a program link may see. */
export type PublicProgram = {
  title: string;
  summary: string;
  days: ProgramDay[];
  clientFirstName: string;
  clientGoal: string;
  coachName: string;
  /** The coach's logo as a data URL, or null. */
  coachLogo: string | null;
  updatedAt: string;
};

/**
 * The read-only program behind a share link. Deliberately an explicit list of
 * fields: the program's coach notes ("Notes for you"), ids, the token and the
 * client's full name never leave the server through this public route.
 */
export async function getPublicProgram(shareToken: string): Promise<PublicProgram | null> {
  const db = await getDb();
  if (!db) return null;
  const rows = await db
    .select({ program: programs, client: clients })
    .from(programs)
    .innerJoin(clients, eq(clients.id, programs.clientId))
    .innerJoin(coaches, eq(coaches.id, clients.coachId))
    .where(and(eq(programs.shareToken, shareToken), eq(programs.status, "assigned"), eq(coaches.isDemo, false)))
    .limit(1);
  const row = rows[0];
  if (!row) return null;
  return {
    title: row.program.title,
    summary: row.program.summary,
    days: row.program.days,
    clientFirstName: firstName(row.client.name),
    clientGoal: row.client.goal,
    coachName: await getCoachName(row.client.coachId),
    coachLogo: logoDataUrl(await getCoachLogo(row.client.coachId)),
    updatedAt: new Date(row.program.updatedAt).toISOString(),
  };
}

/** "Sam Example" -> "Sam": public pages never show a client's full name. */
export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] || "there";
}

export async function revokeProgramShare(coachId: number, programId: number): Promise<boolean> {
  const db = await requireDb();
  const rows = await db
    .select({ id: programs.id })
    .from(programs)
    .innerJoin(clients, eq(clients.id, programs.clientId))
    .where(and(eq(programs.id, programId), eq(clients.coachId, coachId)))
    .limit(1);
  if (!rows[0]) return false;
  // Only the link stops working; the program stays assigned to the client.
  const result = await db
    .update(programs)
    .set({ shareToken: null })
    .where(eq(programs.id, programId));
  return result[0].affectedRows === 1;
}

/** A fresh read-only link for this coach's assigned program; null if it isn't theirs or isn't assigned. */
export async function createProgramShare(coachId: number, programId: number): Promise<string | null> {
  const db = await requireDb();
  const rows = await db
    .select({ id: programs.id })
    .from(programs)
    .innerJoin(clients, eq(clients.id, programs.clientId))
    .where(and(eq(programs.id, programId), eq(clients.coachId, coachId), eq(programs.status, "assigned")))
    .limit(1);
  if (!rows[0]) return null;
  const token = nanoid(32);
  await db.update(programs).set({ shareToken: token }).where(eq(programs.id, programId));
  return token;
}

export async function getClientByToken(token: string): Promise<ClientRow | undefined> {
  const db = await getDb();
  if (!db) return undefined;
  const rows = await db
    .select({ client: clients })
    .from(clients)
    .innerJoin(coaches, eq(coaches.id, clients.coachId))
    .where(and(eq(clients.checkInToken, token), isNull(clients.checkInRevokedAt), eq(coaches.isDemo, false)))
    .limit(1);
  return rows[0]?.client;
}

export async function getCoachName(coachId: number): Promise<string> {
  const coach = await getCoachById(coachId);
  return coach?.name ?? "Your coach";
}

/* ----------------------------------------------------------------- check-ins */

export async function listCheckIns(
  coachId: number,
  clientId?: number
): Promise<CheckInRecord[]> {
  const db = await requireDb();
  const rows = await db
    .select({ checkIn: checkIns, clientName: clients.name })
    .from(checkIns)
    .innerJoin(clients, eq(clients.id, checkIns.clientId))
    .where(
      clientId === undefined
        ? eq(clients.coachId, coachId)
        : and(eq(clients.coachId, coachId), eq(checkIns.clientId, clientId))
    )
    .orderBy(desc(checkIns.submittedAt))
    .limit(60);
  return rows.map(r => toCheckInRecord(r.checkIn, r.clientName));
}

export async function createCheckIn(input: {
  clientId: number;
  answers: CheckInAnswers;
  summary: string;
  flag: CheckInFlag;
  flagReason: string;
  source: "sample" | "form";
  submittedAt?: Date;
  isRead?: boolean;
}): Promise<number> {
  const db = await requireDb();
  const [result] = await db
    .insert(checkIns)
    .values({
      clientId: input.clientId,
      answers: input.answers,
      summary: input.summary,
      flag: input.flag,
      flagReason: input.flagReason,
      source: input.source,
      isRead: input.isRead ?? false,
      ...(input.submittedAt ? { submittedAt: input.submittedAt } : {}),
    })
    .$returningId();
  // A submitted check-in resets the missed streak for that client.
  await db
    .update(clients)
    .set({ missedCheckIns: 0 })
    .where(eq(clients.id, input.clientId));
  return result.id;
}

/**
 * A check-in from this client with the same answers in the last `withinMs`
 * (a double tap, a refresh, a slow connection retried). Returns its id.
 */
export async function findRecentDuplicateCheckIn(
  clientId: number,
  answers: CheckInAnswers,
  withinMs: number
): Promise<number | null> {
  const db = await requireDb();
  const rows = await db
    .select({ id: checkIns.id, answers: checkIns.answers })
    .from(checkIns)
    .where(and(eq(checkIns.clientId, clientId), gte(checkIns.submittedAt, new Date(Date.now() - withinMs))))
    .orderBy(desc(checkIns.submittedAt))
    .limit(10);
  return rows.find(row => sameAnswers(row.answers, answers))?.id ?? null;
}

export async function getCheckInById(
  coachId: number,
  checkInId: number
): Promise<CheckInRecord | null> {
  const db = await requireDb();
  const rows = await db
    .select({ checkIn: checkIns, clientName: clients.name })
    .from(checkIns)
    .innerJoin(clients, eq(clients.id, checkIns.clientId))
    .where(and(eq(checkIns.id, checkInId), eq(clients.coachId, coachId)))
    .limit(1);
  const row = rows[0];
  return row ? toCheckInRecord(row.checkIn, row.clientName) : null;
}

export async function updateCheckInSummary(
  checkInId: number,
  summary: string,
  flag: CheckInFlag,
  flagReason: string
): Promise<void> {
  const db = await requireDb();
  await db
    .update(checkIns)
    .set({ summary, flag, flagReason })
    .where(eq(checkIns.id, checkInId));
}

export async function markCheckInsRead(coachId: number, ids: number[]): Promise<void> {
  if (ids.length === 0) return;
  const db = await requireDb();
  const owned = await db
    .select({ id: checkIns.id })
    .from(checkIns)
    .innerJoin(clients, eq(clients.id, checkIns.clientId))
    .where(and(eq(clients.coachId, coachId), inArray(checkIns.id, ids)));
  if (owned.length === 0) return;
  await db
    .update(checkIns)
    .set({ isRead: true })
    .where(inArray(checkIns.id, owned.map(o => o.id)));
}

/* ------------------------------------------------------------------- notes */

export async function upsertCoachNotes(
  clientId: number,
  body: string
): Promise<{ body: string; updatedAt: string }> {
  const db = await requireDb();
  await db
    .insert(coachNotes)
    .values({ clientId, body })
    .onDuplicateKeyUpdate({ set: { body } });
  const rows = await db.select().from(coachNotes).where(eq(coachNotes.clientId, clientId)).limit(1);
  return {
    body: rows[0]?.body ?? body,
    updatedAt: (rows[0]?.updatedAt ?? new Date()).toISOString(),
  };
}

/* ---------------------------------------------------------------- programs */

export async function saveProgram(input: {
  clientId: number;
  title: string;
  summary: string;
  coachNotes: string;
  days: ProgramDay[];
  status: ProgramStatus;
}): Promise<SavedProgram> {
  const db = await requireDb();
  if (input.status === "assigned") {
    // Only one program can be assigned to a client at a time.
    await db
      .update(programs)
      .set({ status: "draft" })
      .where(and(eq(programs.clientId, input.clientId), eq(programs.status, "assigned")));
  }
  const [result] = await db
    .insert(programs)
    .values({
      clientId: input.clientId,
      title: input.title,
      summary: input.summary,
      coachNotes: input.coachNotes,
      days: input.days,
      status: input.status,
      shareToken: input.status === "assigned" ? nanoid(32) : null,
    })
    .$returningId();

  const rows = await db.select().from(programs).where(eq(programs.id, result.id)).limit(1);
  const clientRows = await db.select().from(clients).where(eq(clients.id, input.clientId)).limit(1);
  return toSavedProgram(rows[0], clientRows[0]?.name ?? "Client");
}

export async function listProgramsForClient(
  coachId: number,
  clientId: number
): Promise<SavedProgram[]> {
  const client = await getClientRow(coachId, clientId);
  if (!client) return [];
  const db = await requireDb();
  const rows = await db
    .select()
    .from(programs)
    .where(eq(programs.clientId, clientId))
    .orderBy(desc(programs.updatedAt));
  return rows.map(r => toSavedProgram(r, client.name));
}

/* --------------------------------------------------------- client self-logging */

function toBodyweightLog(row: BodyweightLogRow, now = new Date()): BodyweightLog {
  return {
    id: row.id,
    loggedOn: row.loggedOn,
    weightKg: Number(row.weightKg),
    createdAt: new Date(row.createdAt).toISOString(),
    // Clients can fix their own entries for a while; never one the coach entered.
    editable: row.enteredBy === "client" && isWithinEditWindow(row.createdAt, now),
    enteredBy: row.enteredBy,
  };
}

function toLiftLog(row: LiftLogRow, now = new Date()): LiftLog {
  return {
    id: row.id,
    loggedOn: row.loggedOn,
    exercise: row.exercise,
    sets: row.sets,
    reps: row.reps,
    weightKg: Number(row.weightKg),
    note: row.note,
    createdAt: new Date(row.createdAt).toISOString(),
    editable: row.enteredBy === "client" && isWithinEditWindow(row.createdAt, now),
    enteredBy: row.enteredBy,
  };
}

/** A client's own logs on or after a date (YYYY-MM-DD), newest first. */
export async function listClientLogs(
  clientId: number,
  sinceIso: string,
  limit = 400
): Promise<{ bodyweights: BodyweightLog[]; lifts: LiftLog[] }> {
  const db = await requireDb();
  const [weights, lifts] = await Promise.all([
    db
      .select()
      .from(bodyweightLogs)
      .where(and(eq(bodyweightLogs.clientId, clientId), gte(bodyweightLogs.loggedOn, sinceIso)))
      .orderBy(desc(bodyweightLogs.loggedOn), desc(bodyweightLogs.id))
      .limit(limit),
    db
      .select()
      .from(liftLogs)
      .where(and(eq(liftLogs.clientId, clientId), gte(liftLogs.loggedOn, sinceIso)))
      .orderBy(desc(liftLogs.loggedOn), desc(liftLogs.id))
      .limit(limit),
  ]);
  const now = new Date();
  return { bodyweights: weights.map(row => toBodyweightLog(row, now)), lifts: lifts.map(row => toLiftLog(row, now)) };
}

/** Exercise names from the client's assigned program, for the logging page's suggestions. */
export async function getAssignedProgramExercises(clientId: number): Promise<string[]> {
  const db = await requireDb();
  const rows = await db
    .select({ days: programs.days })
    .from(programs)
    .where(and(eq(programs.clientId, clientId), eq(programs.status, "assigned")))
    .limit(1);
  return (rows[0]?.days ?? []).flatMap(day => day.exercises.map(exercise => exercise.name));
}

/** Day ids of the client's assigned program (newest assigned one), for checking a coach-logged session. */
export async function getAssignedProgramDayIds(clientId: number): Promise<string[]> {
  const db = await requireDb();
  const rows = await db
    .select({ days: programs.days })
    .from(programs)
    .where(and(eq(programs.clientId, clientId), eq(programs.status, "assigned")))
    .orderBy(desc(programs.updatedAt))
    .limit(1);
  return (rows[0]?.days ?? []).map(day => day.id);
}

/** Entries this client created today (both kinds), for the daily cap. */
export async function countClientEntriesToday(clientId: number): Promise<number> {
  const db = await requireDb();
  const startOfDay = new Date(`${todayIso()}T00:00:00`);
  const [weights, lifts] = await Promise.all([
    db
      .select({ value: sql<number>`count(*)` })
      .from(bodyweightLogs)
      .where(and(eq(bodyweightLogs.clientId, clientId), gte(bodyweightLogs.createdAt, startOfDay))),
    db
      .select({ value: sql<number>`count(*)` })
      .from(liftLogs)
      .where(and(eq(liftLogs.clientId, clientId), gte(liftLogs.createdAt, startOfDay))),
  ]);
  return Number(weights[0]?.value ?? 0) + Number(lifts[0]?.value ?? 0);
}

/** Logging bodyweight again on the same day replaces that day's entry. */
export async function upsertBodyweight(clientId: number, input: BodyweightInput): Promise<void> {
  const db = await requireDb();
  await db
    .insert(bodyweightLogs)
    .values({ clientId, loggedOn: input.loggedOn, weightKg: input.weightKg, enteredBy: "client" })
    .onDuplicateKeyUpdate({ set: { weightKg: input.weightKg, enteredBy: "client", createdAt: new Date() } });
}

/* ------------------------------------------------- coach logs for the client */

/** A day (YYYY-MM-DD) as a timestamp at local midday, so it stays the same day in every time zone nearby. */
function middayOf(iso: string): Date {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(year, month - 1, day, 12);
}

function toLoggedSession(row: { performedAt: Date; programDayId: string | null; status: "completed" | "missed" }) {
  return { performedOn: todayIso(new Date(row.performedAt)), programDayId: row.programDayId, status: row.status };
}

/** The coach records a weigh-in (one per day: it replaces that day's entry). False if not their client. */
export async function upsertBodyweightAsCoach(coachId: number, clientId: number, input: BodyweightInput): Promise<boolean> {
  if (!(await getClientRow(coachId, clientId))) return false;
  const db = await requireDb();
  await db
    .insert(bodyweightLogs)
    .values({ clientId, loggedOn: input.loggedOn, weightKg: input.weightKg, enteredBy: "coach" })
    .onDuplicateKeyUpdate({ set: { weightKg: input.weightKg, enteredBy: "coach", createdAt: new Date() } });
  return true;
}

/**
 * The coach adds a lift for their client, or edits one they entered before.
 * Returns the entry's id, or null when the client or entry isn't theirs (or
 * the entry was the client's own).
 */
export async function saveLiftAsCoach(coachId: number, clientId: number, liftId: number | null, input: LiftInput): Promise<number | null> {
  if (!(await getClientRow(coachId, clientId))) return null;
  const db = await requireDb();
  if (liftId === null) {
    const [result] = await db.insert(liftLogs).values({ clientId, ...input, enteredBy: "coach" }).$returningId();
    return result.id;
  }
  const owned = and(eq(liftLogs.id, liftId), eq(liftLogs.clientId, clientId), eq(liftLogs.enteredBy, "coach"));
  if ((await db.select({ id: liftLogs.id }).from(liftLogs).where(owned).limit(1)).length === 0) return null;
  await db.update(liftLogs).set(input).where(owned);
  return liftId;
}

export type CoachSessionInput = {
  performedOn: string;
  name: string;
  focus: string;
  status: "completed" | "missed";
  programDayId: string | null;
  note: string | null;
};

/** The coach adds a workout session, or edits one they logged. Null when not theirs. */
export async function saveSessionAsCoach(coachId: number, clientId: number, sessionId: number | null, input: CoachSessionInput): Promise<number | null> {
  if (!(await getClientRow(coachId, clientId))) return null;
  const db = await requireDb();
  const values = {
    performedAt: middayOf(input.performedOn),
    name: input.name,
    focus: input.focus,
    status: input.status,
    programDayId: input.programDayId,
    note: input.note,
  };
  if (sessionId === null) {
    const [result] = await db.insert(workoutSessions).values({ clientId, volumeKg: 0, source: "coach", ...values }).$returningId();
    return result.id;
  }
  const owned = and(eq(workoutSessions.id, sessionId), eq(workoutSessions.clientId, clientId), eq(workoutSessions.source, "coach"));
  if ((await db.select({ id: workoutSessions.id }).from(workoutSessions).where(owned).limit(1)).length === 0) return null;
  await db.update(workoutSessions).set(values).where(owned);
  return sessionId;
}

/** Deletes one of this coach's clients' sessions. */
export async function deleteSessionAsCoach(coachId: number, sessionId: number): Promise<boolean> {
  const db = await requireDb();
  const rows = await db
    .select({ id: workoutSessions.id })
    .from(workoutSessions)
    .innerJoin(clients, eq(clients.id, workoutSessions.clientId))
    .where(and(eq(workoutSessions.id, sessionId), eq(clients.coachId, coachId)))
    .limit(1);
  if (!rows[0]) return false;
  await db.delete(workoutSessions).where(eq(workoutSessions.id, sessionId));
  return true;
}

export async function addLift(clientId: number, input: LiftInput): Promise<number> {
  const db = await requireDb();
  const [result] = await db
    .insert(liftLogs)
    .values({ clientId, ...input })
    .$returningId();
  return result.id;
}

/**
 * Client-side edit: only the client's own entry, and only inside the edit
 * window. Returns false when the entry is missing, someone else's, or locked.
 */
export async function updateClientLift(clientId: number, liftId: number, input: LiftInput): Promise<boolean> {
  const db = await requireDb();
  const rows = await db
    .select()
    .from(liftLogs)
    .where(and(eq(liftLogs.id, liftId), eq(liftLogs.clientId, clientId)))
    .limit(1);
  if (!rows[0] || rows[0].enteredBy !== "client" || !isWithinEditWindow(rows[0].createdAt)) return false;
  await db.update(liftLogs).set(input).where(and(eq(liftLogs.id, liftId), eq(liftLogs.clientId, clientId)));
  return true;
}

export async function deleteClientLog(
  clientId: number,
  kind: "bodyweight" | "lift",
  id: number
): Promise<boolean> {
  const db = await requireDb();
  const table = kind === "bodyweight" ? bodyweightLogs : liftLogs;
  const rows = await db
    .select({ createdAt: table.createdAt, enteredBy: table.enteredBy })
    .from(table)
    .where(and(eq(table.id, id), eq(table.clientId, clientId)))
    .limit(1);
  if (!rows[0] || rows[0].enteredBy !== "client" || !isWithinEditWindow(rows[0].createdAt)) return false;
  await db.delete(table).where(and(eq(table.id, id), eq(table.clientId, clientId)));
  return true;
}

/** Coach-side delete: any age, but only for a client on this coach's roster. */
export async function deleteLogAsCoach(
  coachId: number,
  kind: "bodyweight" | "lift",
  id: number
): Promise<boolean> {
  const db = await requireDb();
  const table = kind === "bodyweight" ? bodyweightLogs : liftLogs;
  const rows = await db
    .select({ id: table.id })
    .from(table)
    .innerJoin(clients, eq(clients.id, table.clientId))
    .where(and(eq(table.id, id), eq(clients.coachId, coachId)))
    .limit(1);
  if (!rows[0]) return false;
  await db.delete(table).where(eq(table.id, id));
  return true;
}

/* ----------------------------------------------------------- progress photos */

/** Photos still visible to the coach (not waiting for deletion). */
export async function countActivePhotos(clientId: number): Promise<number> {
  const db = await requireDb();
  const rows = await db
    .select({ value: sql<number>`count(*)` })
    .from(progressPhotos)
    .where(and(eq(progressPhotos.clientId, clientId), isNull(progressPhotos.deleteRequestedAt)));
  return Number(rows[0]?.value ?? 0);
}

export async function countPhotosUploadedToday(clientId: number): Promise<number> {
  const db = await requireDb();
  const startOfDay = new Date(`${todayIso()}T00:00:00`);
  const rows = await db
    .select({ value: sql<number>`count(*)` })
    .from(progressPhotos)
    .where(and(eq(progressPhotos.clientId, clientId), gte(progressPhotos.uploadedAt, startOfDay)));
  return Number(rows[0]?.value ?? 0);
}

export async function insertProgressPhoto(
  row: Omit<ProgressPhotoRow, "id" | "uploadedAt" | "deleteRequestedAt">
): Promise<number> {
  const db = await requireDb();
  const [result] = await db.insert(progressPhotos).values(row).$returningId();
  return result.id;
}

/** A coach's view of one client's photos, newest first. */
export async function listPhotosForCoach(coachId: number, clientId: number): Promise<ProgressPhotoRow[]> {
  const client = await getClientRow(coachId, clientId);
  if (!client) return [];
  const db = await requireDb();
  return db
    .select()
    .from(progressPhotos)
    .where(and(eq(progressPhotos.clientId, clientId), isNull(progressPhotos.deleteRequestedAt)))
    .orderBy(desc(progressPhotos.takenOn), desc(progressPhotos.uploadedAt));
}

/**
 * Hides a photo at once and queues its files for removal. Only for a client on
 * this coach's roster; returns false otherwise.
 */
export async function requestPhotoDeletion(coachId: number, photoId: number): Promise<boolean> {
  const db = await requireDb();
  const rows = await db
    .select({ id: progressPhotos.id })
    .from(progressPhotos)
    .innerJoin(clients, eq(clients.id, progressPhotos.clientId))
    .where(and(eq(progressPhotos.id, photoId), eq(clients.coachId, coachId), isNull(progressPhotos.deleteRequestedAt)))
    .limit(1);
  if (!rows[0]) return false;
  await db.update(progressPhotos).set({ deleteRequestedAt: new Date() }).where(eq(progressPhotos.id, photoId));
  return true;
}

export async function listPhotosAwaitingDeletion(limit = 50): Promise<ProgressPhotoRow[]> {
  const db = await requireDb();
  return db
    .select()
    .from(progressPhotos)
    .where(sql`${progressPhotos.deleteRequestedAt} is not null`)
    .limit(limit);
}

/** Removes the database row once its stored files are gone. */
export async function removePhotoRow(photoId: number): Promise<void> {
  const db = await requireDb();
  await db.delete(progressPhotos).where(eq(progressPhotos.id, photoId));
}

/* ------------------------------------------------------------------ AI usage */

/** Adds one model request to today's totals. */
export async function recordAiUsage(entry: {
  kind: "program" | "summary" | "message";
  ok: boolean;
  inputTokens: number;
  outputTokens: number;
}): Promise<void> {
  const db = await getDb();
  if (!db) return;
  const values = {
    day: todayIso(),
    kind: entry.kind,
    calls: 1,
    failures: entry.ok ? 0 : 1,
    inputTokens: entry.inputTokens,
    outputTokens: entry.outputTokens,
  };
  await db
    .insert(aiUsage)
    .values(values)
    .onDuplicateKeyUpdate({
      set: {
        calls: sql`${aiUsage.calls} + 1`,
        failures: sql`${aiUsage.failures} + ${values.failures}`,
        inputTokens: sql`${aiUsage.inputTokens} + ${values.inputTokens}`,
        outputTokens: sql`${aiUsage.outputTokens} + ${values.outputTokens}`,
      },
    });
}

/** Model calls (retries included) sent today across every coach. */
export async function aiCallsToday(): Promise<number> {
  const db = await requireDb();
  const rows = await db
    .select({ value: sql<number>`coalesce(sum(${aiUsage.calls}), 0)` })
    .from(aiUsage)
    .where(eq(aiUsage.day, todayIso()));
  return Number(rows[0]?.value ?? 0);
}

/** Counts one AI request against a coach's daily total and returns the new total. */
export async function addCoachAiRequest(coachId: number, kind: "program" | "summary" | "message"): Promise<number> {
  const db = await requireDb();
  const day = todayIso();
  await db
    .insert(aiCoachUsage)
    .values({ day, coachId, kind, requests: 1 })
    .onDuplicateKeyUpdate({ set: { requests: sql`${aiCoachUsage.requests} + 1` } });
  const rows = await db
    .select({ requests: aiCoachUsage.requests })
    .from(aiCoachUsage)
    .where(and(eq(aiCoachUsage.day, day), eq(aiCoachUsage.coachId, coachId), eq(aiCoachUsage.kind, kind)))
    .limit(1);
  return rows[0]?.requests ?? 1;
}

/** Daily totals for the last `days` days, newest first. */
export async function listAiUsage(days = 30) {
  const db = await requireDb();
  return db
    .select()
    .from(aiUsage)
    .where(gte(aiUsage.day, shiftIsoDays(todayIso(), -(days - 1))))
    .orderBy(desc(aiUsage.day), aiUsage.kind);
}

/* ------------------------------------------------------------ attention queue */

/** Everything the weekly attention queue needs about each of this coach's clients, in four queries. */
export async function getAttentionRoster(coachId: number, onlyClientId?: number): Promise<AttentionClientInput[]> {
  const db = await requireDb();
  const rows = await db
    .select()
    .from(clients)
    .where(onlyClientId === undefined ? eq(clients.coachId, coachId) : and(eq(clients.coachId, coachId), eq(clients.id, onlyClientId)))
    .orderBy(clients.name);
  if (rows.length === 0) return [];
  const ids = rows.map(row => row.id);

  const liftsSince = shiftIsoDays(todayIso(), -35);
  const [checkInRows, programRows, weightDays, liftDays, recentLiftRows, recentSessionRows] = await Promise.all([
    db
      .select({
        id: checkIns.id,
        clientId: checkIns.clientId,
        submittedAt: checkIns.submittedAt,
        answers: checkIns.answers,
        flag: checkIns.flag,
        flagReason: checkIns.flagReason,
        isRead: checkIns.isRead,
      })
      .from(checkIns)
      .where(inArray(checkIns.clientId, ids))
      .orderBy(desc(checkIns.submittedAt), desc(checkIns.id)),
    db
      .select({ clientId: programs.clientId, updatedAt: programs.updatedAt, createdAt: programs.createdAt, days: programs.days })
      .from(programs)
      .where(and(inArray(programs.clientId, ids), eq(programs.status, "assigned"))),
    db
      .select({ clientId: bodyweightLogs.clientId, day: sql<string>`max(${bodyweightLogs.loggedOn})`.mapWith(toDateOnly) })
      .from(bodyweightLogs)
      .where(inArray(bodyweightLogs.clientId, ids))
      .groupBy(bodyweightLogs.clientId),
    db
      .select({ clientId: liftLogs.clientId, day: sql<string>`max(${liftLogs.loggedOn})`.mapWith(toDateOnly) })
      .from(liftLogs)
      .where(inArray(liftLogs.clientId, ids))
      .groupBy(liftLogs.clientId),
    db
      .select({ clientId: liftLogs.clientId, loggedOn: liftLogs.loggedOn, exercise: liftLogs.exercise })
      .from(liftLogs)
      .where(and(inArray(liftLogs.clientId, ids), gte(liftLogs.loggedOn, liftsSince))),
    db
      .select({ clientId: workoutSessions.clientId, performedAt: workoutSessions.performedAt, programDayId: workoutSessions.programDayId, status: workoutSessions.status })
      .from(workoutSessions)
      .where(and(inArray(workoutSessions.clientId, ids), eq(workoutSessions.source, "coach"), gte(workoutSessions.performedAt, middayOf(liftsSince)))),
  ]);

  const byClient = new Map<number, AttentionClientInput>();
  for (const row of rows) {
    byClient.set(row.id, {
      id: row.id,
      name: row.name,
      isSample: row.isSample,
      checkInToken: row.checkInToken,
      phone: row.phone,
      daysPerWeek: row.daysPerWeek,
      addedAt: new Date(row.startedOn),
      missedCheckIns: row.missedCheckIns,
      checkIns: [],
      assignedProgramUpdatedAt: null,
      assignedProgram: null,
      recentLifts: [],
      recentSessions: [],
      lastLoggedOn: null,
    });
  }
  for (const row of checkInRows) {
    const entry = byClient.get(row.clientId);
    // The rules look at the newest few only.
    if (entry && entry.checkIns.length < 6) entry.checkIns.push({ ...row, submittedAt: new Date(row.submittedAt) });
  }
  for (const row of programRows) {
    const entry = byClient.get(row.clientId);
    const updated = new Date(row.updatedAt);
    if (entry && (!entry.assignedProgramUpdatedAt || updated > entry.assignedProgramUpdatedAt)) {
      entry.assignedProgramUpdatedAt = updated;
      entry.assignedProgram = { days: row.days, assignedAt: new Date(row.createdAt) };
    }
  }
  for (const row of recentLiftRows) byClient.get(row.clientId)?.recentLifts.push({ loggedOn: row.loggedOn, exercise: row.exercise });
  for (const row of recentSessionRows) byClient.get(row.clientId)?.recentSessions.push(toLoggedSession(row));
  for (const row of [...weightDays, ...liftDays]) {
    const entry = byClient.get(row.clientId);
    if (entry && row.day && (!entry.lastLoggedOn || row.day > entry.lastLoggedOn)) entry.lastLoggedOn = row.day;
  }
  return rows.map(row => byClient.get(row.id)!);
}

export async function listAttentionActions(coachId: number, weekStart: string): Promise<AttentionActionInput[]> {
  const db = await requireDb();
  const rows = await db
    .select()
    .from(attentionActions)
    .where(and(eq(attentionActions.coachId, coachId), eq(attentionActions.weekStart, weekStart)));
  return rows.map(row => ({
    id: row.id,
    clientId: row.clientId,
    outcome: row.outcome,
    note: row.note,
    createdAt: new Date(row.createdAt),
  }));
}

/** Records what the coach did for one of their clients this week. Null if the client isn't theirs. */
export async function recordAttentionAction(
  coachId: number,
  input: { clientId: number; weekStart: string; outcome: AttentionOutcome; note: string | null; signals: string[] }
): Promise<number | null> {
  if (!(await getClientRow(coachId, input.clientId))) return null;
  const db = await requireDb();
  const [result] = await db
    .insert(attentionActions)
    .values({
      coachId,
      clientId: input.clientId,
      weekStart: input.weekStart,
      outcome: input.outcome,
      note: input.note,
      signals: input.signals.join(" · ").slice(0, 500),
    })
    .$returningId();
  return result.id;
}

/** Removes one of this coach's actions (the "Undo" after marking a client handled). */
export async function deleteAttentionAction(coachId: number, actionId: number): Promise<boolean> {
  const db = await requireDb();
  const rows = await db
    .select({ id: attentionActions.id })
    .from(attentionActions)
    .where(and(eq(attentionActions.id, actionId), eq(attentionActions.coachId, coachId)))
    .limit(1);
  if (rows.length === 0) return false;
  await db.delete(attentionActions).where(and(eq(attentionActions.id, actionId), eq(attentionActions.coachId, coachId)));
  return true;
}

/** The client's handled weeks, newest first. Empty if the client isn't this coach's. */
export async function listAttentionHistory(coachId: number, clientId: number, limit = 20): Promise<AttentionHistoryEntry[]> {
  const db = await requireDb();
  const rows = await db
    .select()
    .from(attentionActions)
    .where(and(eq(attentionActions.coachId, coachId), eq(attentionActions.clientId, clientId)))
    .orderBy(desc(attentionActions.createdAt), desc(attentionActions.id))
    .limit(limit);
  return rows.map(row => ({
    id: row.id,
    weekStart: row.weekStart,
    outcome: row.outcome,
    note: row.note,
    signals: row.signals ? row.signals.split(" · ").filter(Boolean) : [],
    at: new Date(row.createdAt).toISOString(),
  }));
}

/** Id of this client's newest check-in, or null when they have none. */
export async function latestCheckInId(clientId: number): Promise<number | null> {
  const db = await requireDb();
  const rows = await db
    .select({ id: checkIns.id })
    .from(checkIns)
    .where(eq(checkIns.clientId, clientId))
    .orderBy(desc(checkIns.submittedAt), desc(checkIns.id))
    .limit(1);
  return rows[0]?.id ?? null;
}

/**
 * Marks this client's check-ins up to and including `upToId` as read: the ones
 * the coach saw in the queue when they handled the client. Anything newer stays unread.
 */
export async function markClientCheckInsRead(coachId: number, clientId: number, upToId: number): Promise<void> {
  if (!(await getClientRow(coachId, clientId))) return;
  const db = await requireDb();
  await db
    .update(checkIns)
    .set({ isRead: true })
    .where(and(eq(checkIns.clientId, clientId), eq(checkIns.isRead, false), lte(checkIns.id, upToId)));
}

/* ---------------------------------------------------------------- coach logo */

export async function getCoachLogo(coachId: number): Promise<Buffer | null> {
  const db = await requireDb();
  const rows = await db.select({ image: coachLogos.image }).from(coachLogos).where(eq(coachLogos.coachId, coachId)).limit(1);
  return rows[0]?.image ?? null;
}

export async function saveCoachLogo(coachId: number, image: Buffer): Promise<void> {
  const db = await requireDb();
  await db.insert(coachLogos).values({ coachId, image }).onDuplicateKeyUpdate({ set: { image } });
}

export async function deleteCoachLogo(coachId: number): Promise<void> {
  const db = await requireDb();
  await db.delete(coachLogos).where(eq(coachLogos.coachId, coachId));
}

/* ------------------------------------------------------------- beta signups */

/** Saves a landing-page signup; the same email again changes nothing. */
export async function addBetaSignup(input: { email: string; name: string | null; consentVersion: string }): Promise<void> {
  const db = await requireDb();
  await db
    .insert(betaSignups)
    .values({ email: input.email.trim().toLowerCase(), name: input.name, consentVersion: input.consentVersion })
    .onDuplicateKeyUpdate({ set: { id: sql`id` } });
}

export async function listBetaSignups() {
  const db = await requireDb();
  return db.select().from(betaSignups).orderBy(desc(betaSignups.createdAt), desc(betaSignups.id)).limit(1000);
}

export async function deleteBetaSignup(id: number): Promise<boolean> {
  const db = await requireDb();
  const rows = await db.select({ id: betaSignups.id }).from(betaSignups).where(eq(betaSignups.id, id)).limit(1);
  if (rows.length === 0) return false;
  await db.delete(betaSignups).where(eq(betaSignups.id, id));
  return true;
}

/* --------------------------------------------------------- password resets */

/** Stores a new reset link for the coach and removes their older unused ones (and long-expired rows). */
export async function createPasswordReset(coachId: number, tokenHash: string, expiresAt: Date): Promise<void> {
  const db = await requireDb();
  await db.delete(passwordResets).where(or(eq(passwordResets.coachId, coachId), lt(passwordResets.expiresAt, new Date(Date.now() - DAY_MS))));
  await db.insert(passwordResets).values({ coachId, tokenHash, expiresAt });
}

/**
 * Uses a reset link: marks it used only if it exists, is unused and hasn't
 * expired, in one statement, so it can't be used twice. Returns the coach id.
 */
export async function consumePasswordReset(tokenHash: string, now = new Date()): Promise<number | null> {
  const db = await requireDb();
  const [result] = await db
    .update(passwordResets)
    .set({ usedAt: now })
    .where(and(eq(passwordResets.tokenHash, tokenHash), isNull(passwordResets.usedAt), gt(passwordResets.expiresAt, now)));
  if (Number((result as { affectedRows?: number }).affectedRows ?? 0) !== 1) return null;
  const rows = await db.select({ coachId: passwordResets.coachId }).from(passwordResets).where(eq(passwordResets.tokenHash, tokenHash)).limit(1);
  const coachId = rows[0]?.coachId ?? null;
  // Any other link this coach asked for stops working too.
  if (coachId !== null) await db.delete(passwordResets).where(and(eq(passwordResets.coachId, coachId), isNull(passwordResets.usedAt)));
  return coachId;
}

/* ---------------------------------------------------------- check-in form */

/** The coach's check-in questions, or the default five when they haven't changed them. */
export async function getCheckInQuestions(coachId: number): Promise<{ questions: CheckInQuestion[]; isDefault: boolean }> {
  const db = await requireDb();
  const rows = await db.select().from(checkInForms).where(eq(checkInForms.coachId, coachId)).limit(1);
  return rows[0] ? { questions: rows[0].questions, isDefault: false } : { questions: DEFAULT_QUESTIONS, isDefault: true };
}

export async function saveCheckInQuestions(coachId: number, questions: CheckInQuestion[]): Promise<void> {
  const db = await requireDb();
  await db.insert(checkInForms).values({ coachId, questions }).onDuplicateKeyUpdate({ set: { questions } });
}

/** Back to the default five questions. */
export async function resetCheckInQuestions(coachId: number): Promise<void> {
  const db = await requireDb();
  await db.delete(checkInForms).where(eq(checkInForms.coachId, coachId));
}

/* --------------------------------------------------------- program templates */

/** Most templates one coach can keep. */
export const MAX_TEMPLATES_PER_COACH = 50;

function toTemplate(row: typeof programTemplates.$inferSelect): ProgramTemplate {
  return {
    id: row.id,
    name: row.name,
    title: row.title,
    summary: row.summary,
    coachNotes: row.coachNotes,
    days: row.days,
    dayCount: row.days.length,
    exerciseCount: row.days.reduce((total, day) => total + day.exercises.length, 0),
    updatedAt: new Date(row.updatedAt).toISOString(),
    isSample: row.isSample,
  };
}

export async function listProgramTemplates(coachId: number): Promise<ProgramTemplate[]> {
  const db = await requireDb();
  const rows = await db
    .select()
    .from(programTemplates)
    .where(eq(programTemplates.coachId, coachId))
    .orderBy(programTemplates.name, programTemplates.id);
  return rows.map(toTemplate);
}

export async function countProgramTemplates(coachId: number): Promise<number> {
  const db = await requireDb();
  const rows = await db.select({ value: sql<number>`count(*)` }).from(programTemplates).where(eq(programTemplates.coachId, coachId));
  return Number(rows[0]?.value ?? 0);
}

export async function createProgramTemplate(
  coachId: number,
  input: { name: string; title: string; summary: string; coachNotes: string; days: ProgramDay[] }
): Promise<ProgramTemplate> {
  const db = await requireDb();
  const [result] = await db.insert(programTemplates).values({ coachId, ...input }).$returningId();
  const rows = await db.select().from(programTemplates).where(eq(programTemplates.id, result.id)).limit(1);
  return toTemplate(rows[0]);
}

/** One of this coach's programs, for "Save as template". Null if it isn't theirs. */
export async function getProgramForCoach(coachId: number, programId: number): Promise<ProgramRow | null> {
  const db = await requireDb();
  const rows = await db
    .select({ program: programs })
    .from(programs)
    .innerJoin(clients, eq(clients.id, programs.clientId))
    .where(and(eq(programs.id, programId), eq(clients.coachId, coachId)))
    .limit(1);
  return rows[0]?.program ?? null;
}

export async function renameProgramTemplate(coachId: number, id: number, name: string): Promise<boolean> {
  const db = await requireDb();
  const owned = and(eq(programTemplates.id, id), eq(programTemplates.coachId, coachId));
  if ((await db.select({ id: programTemplates.id }).from(programTemplates).where(owned).limit(1)).length === 0) return false;
  await db.update(programTemplates).set({ name }).where(owned);
  return true;
}

export async function deleteProgramTemplate(coachId: number, id: number): Promise<boolean> {
  const db = await requireDb();
  const owned = and(eq(programTemplates.id, id), eq(programTemplates.coachId, coachId));
  if ((await db.select({ id: programTemplates.id }).from(programTemplates).where(owned).limit(1)).length === 0) return false;
  await db.delete(programTemplates).where(owned);
  return true;
}

/* -------------------------------------------------------------------- export */

/** Everything a coach owns, for "Export all data". Only this coach's clients and their rows. */
export async function getExportData(coachId: number) {
  const db = await requireDb();
  const clientRows = await db.select().from(clients).where(eq(clients.coachId, coachId)).orderBy(clients.name);
  const ids = clientRows.map(row => row.id);
  if (ids.length === 0) {
    return { clients: clientRows, checkIns: [], bodyweights: [], lifts: [], sessions: [], programs: [], notes: [], actions: [] };
  }
  const [checkInRows, bodyweightRows, liftRows, sessionRows, programRows, noteRows, actionRows] = await Promise.all([
    db.select().from(checkIns).where(inArray(checkIns.clientId, ids)).orderBy(checkIns.clientId, checkIns.submittedAt),
    db.select().from(bodyweightLogs).where(inArray(bodyweightLogs.clientId, ids)).orderBy(bodyweightLogs.clientId, bodyweightLogs.loggedOn),
    db.select().from(liftLogs).where(inArray(liftLogs.clientId, ids)).orderBy(liftLogs.clientId, liftLogs.loggedOn, liftLogs.id),
    db.select().from(workoutSessions).where(inArray(workoutSessions.clientId, ids)).orderBy(workoutSessions.clientId, workoutSessions.performedAt),
    db.select().from(programs).where(inArray(programs.clientId, ids)).orderBy(programs.clientId, programs.createdAt),
    db.select().from(coachNotes).where(inArray(coachNotes.clientId, ids)),
    db
      .select()
      .from(attentionActions)
      .where(and(eq(attentionActions.coachId, coachId), inArray(attentionActions.clientId, ids)))
      .orderBy(attentionActions.clientId, attentionActions.createdAt),
  ]);
  return {
    clients: clientRows,
    checkIns: checkInRows,
    bodyweights: bodyweightRows,
    lifts: liftRows,
    sessions: sessionRows,
    programs: programRows,
    notes: noteRows,
    actions: actionRows,
  };
}

export type ExportData = Awaited<ReturnType<typeof getExportData>>;

/* ------------------------------------------------------------------ deletion */

/**
 * Permanently removes clients and everything that belongs to them, in one
 * transaction. Their photos are queued (hidden at once); the caller then runs
 * processPhotoDeletions to remove the stored files.
 */
async function deleteClientsData(tx: Parameters<Parameters<Awaited<ReturnType<typeof requireDb>>["transaction"]>[0]>[0], ids: number[]) {
  if (ids.length === 0) return;
  await tx.delete(checkIns).where(inArray(checkIns.clientId, ids));
  await tx.delete(workoutSessions).where(inArray(workoutSessions.clientId, ids));
  await tx.delete(programs).where(inArray(programs.clientId, ids));
  await tx.delete(coachNotes).where(inArray(coachNotes.clientId, ids));
  await tx.delete(bodyweightLogs).where(inArray(bodyweightLogs.clientId, ids));
  await tx.delete(liftLogs).where(inArray(liftLogs.clientId, ids));
  await tx.delete(attentionActions).where(inArray(attentionActions.clientId, ids));
  await tx
    .update(progressPhotos)
    .set({ deleteRequestedAt: new Date() })
    .where(and(inArray(progressPhotos.clientId, ids), isNull(progressPhotos.deleteRequestedAt)));
  await tx.delete(clients).where(inArray(clients.id, ids));
}

/** Deletes one client of this coach and all their data. False if not on the roster. */
export async function deleteClientCompletely(coachId: number, clientId: number): Promise<boolean> {
  const db = await requireDb();
  if (!(await getClientRow(coachId, clientId))) return false;
  await db.transaction(async tx => deleteClientsData(tx, [clientId]));
  return true;
}

/** Deletes a coach account and everything in it: every client, their data, and the coach's feedback. */
export async function deleteCoachCompletely(coachId: number): Promise<{ clients: number }> {
  const db = await requireDb();
  const rows = await db.select({ id: clients.id }).from(clients).where(eq(clients.coachId, coachId));
  const ids = rows.map(row => row.id);
  await db.transaction(async tx => {
    await deleteClientsData(tx, ids);
    await tx.delete(feedback).where(eq(feedback.coachId, coachId));
    await tx.delete(aiCoachUsage).where(eq(aiCoachUsage.coachId, coachId));
    await tx.delete(attentionActions).where(eq(attentionActions.coachId, coachId));
    await tx.delete(programTemplates).where(eq(programTemplates.coachId, coachId));
    await tx.delete(checkInForms).where(eq(checkInForms.coachId, coachId));
    await tx.delete(passwordResets).where(eq(passwordResets.coachId, coachId));
    await tx.delete(coachLogos).where(eq(coachLogos.coachId, coachId));
    await tx.delete(coaches).where(eq(coaches.id, coachId));
  });
  return { clients: ids.length };
}

/* ------------------------------------------------------------------- roster stats */

export async function countClients(coachId: number): Promise<number> {
  const db = await requireDb();
  const rows = await db
    .select({ value: sql<number>`count(*)` })
    .from(clients)
    .where(eq(clients.coachId, coachId));
  return Number(rows[0]?.value ?? 0);
}
