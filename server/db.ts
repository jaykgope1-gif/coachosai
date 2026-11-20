import { and, desc, eq, gt, gte, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { nanoid } from "nanoid";
import { drizzle, type MySql2Database } from "drizzle-orm/mysql2";
import mysql from "mysql2/promise";
import type { Connection as CoreConnection } from "mysql2";
import { SESSION_TIME_ZONE_SQL, dbConnectionOptions } from "./_core/dbConnection";
import {
  accessRequests,
  activityLog,
  aiCoachUsage,
  aiUsage,
  bodyweightLogs,
  checkIns,
  clients,
  coachNotes,
  coaches,
  betaInvites,
  feedback,
  liftLogs,
  programs,
  progressPhotos,
  revokedSessions,
  workoutSessions,
  type BodyweightLogRow,
  type ProgressPhotoRow,
  type LiftLogRow,
  type CheckInRow,
  type ClientRow,
  type AccessRequestRow,
  type BetaInviteRow,
  type Coach,
  type ProgramRow,
} from "../drizzle/schema";
import type {
  BodyweightLog,
  ClientProgress,
  LiftLog,
  CheckInAnswers,
  CheckInFlag,
  CheckInRecord,
  ClientDetail,
  ClientStatus,
  ClientSummary,
  ProgramDay,
  ProgramStatus,
  SavedProgram,
} from "@shared/coach";
import { isSummaryPending } from "@shared/coach";
import { EMPTY_WEEK, type WeeklyValue } from "@shared/weeklyValue";
import { PRICING_SURVEY_PAGE, activityStatus, parseSurveyMessage, type CoachActivity, type PricingSurveyAnswer } from "@shared/beta";
import { AI_REQUESTS_PER_COACH_PER_DAY } from "@shared/const";
import { sameAnswers } from "./checkInRules";
import { dropOffSignals } from "./dropOff";
import { buildClientProgress, checkInStreakWeeks } from "./clientProgress";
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
      // The promise pool passes on the underlying callback-style connection here
      // (mysql2's types say otherwise since 3.2x), so it's called that way.
      pool.on("connection", connection => {
        (connection as unknown as CoreConnection).query(SESSION_TIME_ZONE_SQL, (error: Error | null) => {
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

/** Founder view of coach accounts: no password hashes; client counts help spot test accounts. */
export async function listCoachesForAdmin() {
  const db = await requireDb();
  const [rows, counts] = await Promise.all([
    db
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
      .orderBy(coaches.name),
    db
      .select({ coachId: clients.coachId, value: sql<number>`count(*)` })
      .from(clients)
      .groupBy(clients.coachId),
  ]);
  const byCoach = new Map(counts.map(row => [row.coachId, Number(row.value)]));
  return rows.map(row => ({ ...row, clientCount: byCoach.get(row.id) ?? 0 }));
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

/** The conditions that make an invite usable now, by this email. */
function usableInvite(normalizedCode: string, email: string, now: Date) {
  return and(
    eq(betaInvites.code, normalizedCode),
    lt(betaInvites.uses, betaInvites.maxUses),
    isNull(betaInvites.revokedAt),
    or(isNull(betaInvites.expiresAt), gt(betaInvites.expiresAt, now)),
    or(isNull(betaInvites.email), eq(betaInvites.email, email.trim().toLowerCase()))
  );
}

/** Whether this invite could be used by this email right now (without using it). */
export async function isInviteUsable(code: string, email: string): Promise<boolean> {
  const db = await requireDb();
  const rows = await db.select({ id: betaInvites.id }).from(betaInvites).where(usableInvite(code.trim().toUpperCase(), email, new Date())).limit(1);
  return rows.length === 1;
}

/** Uses one go of an invite, if it's usable by this email: one database statement, so two people can't both use the last go. */
export async function consumeBetaInvite(code: string, email: string): Promise<BetaInviteRow | undefined> {
  const db = await requireDb();
  const normalized = code.trim().toUpperCase();
  const now = new Date();
  const result = await db
    .update(betaInvites)
    .set({ uses: sql`${betaInvites.uses} + 1`, lastUsedAt: now })
    .where(usableInvite(normalized, email, now));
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
  /** Only this email may use the invite (invites made from a beta request). */
  email?: string | null;
  maxUses?: number;
  expiresAt?: Date | null;
}): Promise<BetaInviteRow> {
  const db = await requireDb();
  const code = input.code.trim().toUpperCase();
  await db.insert(betaInvites).values({
    code,
    label: input.label.trim(),
    email: input.email ? input.email.trim().toLowerCase() : null,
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

/* ------------------------------------------------------------- activity log */

export async function insertActivity(row: { coachId: number | null; event: string; ip: string | null; device: string | null; detail?: string }): Promise<void> {
  const db = await requireDb();
  await db.insert(activityLog).values({ ...row, detail: (row.detail ?? "").slice(0, 255) });
}

/** Newest first, with the coach's name and email when the account still exists. */
export async function listActivity(input: { events: readonly string[] | null; limit: number }) {
  const db = await requireDb();
  return db
    .select({
      id: activityLog.id,
      at: activityLog.at,
      event: activityLog.event,
      coachId: activityLog.coachId,
      coachName: coaches.name,
      coachEmail: coaches.email,
      ip: activityLog.ip,
      device: activityLog.device,
      detail: activityLog.detail,
    })
    .from(activityLog)
    .leftJoin(coaches, eq(coaches.id, activityLog.coachId))
    .where(input.events ? inArray(activityLog.event, [...input.events]) : undefined)
    .orderBy(desc(activityLog.at), desc(activityLog.id))
    .limit(input.limit);
}

/** Removes entries older than the cut-off; returns how many went. */
export async function pruneActivity(before: Date): Promise<number> {
  const db = await requireDb();
  const result = await db.delete(activityLog).where(lt(activityLog.at, before));
  return result[0].affectedRows;
}

/* ------------------------------------------------------------ access requests */

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * Saves a "Request beta access" from the landing page. Asking again with the
 * same email updates the details (and brings it back to the top of the list)
 * but keeps its status, so an invited coach isn't shown as new again.
 */
export async function saveAccessRequest(input: {
  name: string;
  email: string;
  whatsappNumber: string | null;
  coachingType: string;
  clientCount: string;
}): Promise<void> {
  const db = await requireDb();
  const values = { ...input, name: input.name.trim(), email: normalizeEmail(input.email) };
  await db
    .insert(accessRequests)
    .values(values)
    .onDuplicateKeyUpdate({
      set: {
        name: values.name,
        whatsappNumber: values.whatsappNumber,
        coachingType: values.coachingType,
        clientCount: values.clientCount,
        updatedAt: new Date(),
        status: sql`if(${accessRequests.status} = 'dismissed', 'new', ${accessRequests.status})`,
      },
    });
}

/** New requests first, then invited, then dismissed; newest first within each. */
export async function listAccessRequests(): Promise<AccessRequestRow[]> {
  const db = await requireDb();
  const rows = await db.select().from(accessRequests).orderBy(desc(accessRequests.updatedAt), desc(accessRequests.id));
  const order = { new: 0, invited: 1, dismissed: 2 } as const;
  return rows.sort((a, b) => order[a.status] - order[b.status]);
}

export async function getAccessRequest(id: number): Promise<AccessRequestRow | null> {
  const db = await requireDb();
  const rows = await db.select().from(accessRequests).where(eq(accessRequests.id, id)).limit(1);
  return rows[0] ?? null;
}

export async function setAccessRequestStatus(id: number, status: AccessRequestRow["status"], inviteCode?: string): Promise<boolean> {
  const db = await requireDb();
  const result = await db
    .update(accessRequests)
    .set(inviteCode === undefined ? { status } : { status, inviteCode })
    .where(eq(accessRequests.id, id));
  return result[0].affectedRows === 1;
}

export async function deleteAccessRequest(id: number): Promise<boolean> {
  const db = await requireDb();
  const result = await db.delete(accessRequests).where(eq(accessRequests.id, id));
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

export type ClientAggregates = {
  lastCheckInAt: Date | null;
  latestFlag: CheckInFlag | null;
  /** Sessions the client reported in their most recent check-in. */
  latestSessionsCompleted: number | null;
  unread: number;
  unreadFlagged: number;
  /** Answers of the latest three check-ins, newest first, for the drop-off rules. */
  recentAnswers: CheckInAnswers[];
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
    map.set(id, { lastCheckInAt: null, latestFlag: null, latestSessionsCompleted: null, unread: 0, unreadFlagged: 0, recentAnswers: [] });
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
    if (entry.recentAnswers.length < 3 && row.answers) entry.recentAnswers.push(row.answers);
    if (!row.isRead) {
      entry.unread += 1;
      if (row.flag === "attention") entry.unreadFlagged += 1;
    }
  }
  return map;
}

export function toSummary(row: ClientRow, agg: ClientAggregates): ClientSummary {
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
    whatsappNumber: row.whatsappNumber,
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
    awaitingFirstCheckIn: agg.lastCheckInAt === null,
    missedCheckIns: row.missedCheckIns,
    unreadCheckIns: agg.unread,
    unreadFlaggedCheckIns: agg.unreadFlagged,
    dropOffSignals: dropOffSignals({
      recent: agg.recentAnswers.map(answers => ({ answers })),
      sessionsPlanned: row.daysPerWeek,
      daysSinceCheckIn: daysSince(agg.lastCheckInAt),
      daysSinceAdded: daysSince(row.startedOn),
    }),
    checkInToken: row.checkInToken,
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
  const aggregates = await loadAggregates(rows.map(r => r.id));
  return rows.map(row => toSummary(row, aggregates.get(row.id)!));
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
      .orderBy(desc(workoutSessions.performedAt))
      .limit(12),
    db.select().from(coachNotes).where(eq(coachNotes.clientId, clientId)).limit(1),
    db
      .select()
      .from(programs)
      .where(eq(programs.clientId, clientId))
      .orderBy(desc(programs.updatedAt))
      .limit(6),
  ]);

  const aggregates = await loadAggregates([clientId]);
  const summary = toSummary(row, aggregates.get(clientId)!);
  const sessions = weeklySessions(row, aggregates.get(clientId)!.latestSessionsCompleted);
  const logs = await listClientLogs(clientId, shiftIsoDays(todayIso(), -COACH_LOG_HISTORY_DAYS));
  const hasLogs = logs.bodyweights.length > 0 || logs.lifts.length > 0;
  const focusLiftLog = logs.lifts.find(lift => sameExercise(lift.exercise, row.focusLift));
  const lastLoggedOn =
    [logs.bodyweights[0]?.loggedOn, logs.lifts[0]?.loggedOn].filter(Boolean).sort().pop() ?? null;
  const assigned = programRows.find(p => p.status === "assigned") ?? null;
  const draft = programRows.find(p => p.status === "draft") ?? null;

  return {
    ...summary,
    equipment: row.equipment,
    injuriesNotes: row.injuriesNotes,
    startWeightKg: row.startWeightKg,
    sessionsPlanned: sessions.planned,
    sessionsCompleted: sessions.completed,
    startedOn: new Date(row.startedOn).toISOString(),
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
  goal: string;
  experienceLevel: string;
  daysPerWeek: number;
  equipment: string;
  injuriesNotes: string;
  focusLift?: string;
  /** International digits, null to remove; undefined leaves it as it is (edits). */
  whatsappNumber?: string | null;
};

export async function createClient(coachId: number, input: ClientInput): Promise<number> {
  const db = await requireDb();
  const [result] = await db.insert(clients).values({
    coachId,
    ...input,
    email: input.email.trim() || null,
    whatsappNumber: input.whatsappNumber ?? null,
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
  }).$returningId();
  await db.insert(coachNotes).values({ clientId: result.id, body: "" });
  return result.id;
}

export async function updateClient(coachId: number, clientId: number, input: ClientInput): Promise<void> {
  const db = await requireDb();
  await db.update(clients).set({ ...input, email: input.email.trim() || null }).where(and(eq(clients.id, clientId), eq(clients.coachId, coachId)));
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
  // One transaction: two quick "Assign" taps can't leave two programs assigned.
  const result = await db.transaction(async tx => {
    if (input.status === "assigned") {
      // Only one program can be assigned to a client at a time.
      await tx
        .update(programs)
        .set({ status: "draft" })
        .where(and(eq(programs.clientId, input.clientId), eq(programs.status, "assigned")));
    }
    const [inserted] = await tx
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
    return inserted;
  });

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
    editable: isWithinEditWindow(row.createdAt, now),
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
    editable: isWithinEditWindow(row.createdAt, now),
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
    .values({ clientId, loggedOn: input.loggedOn, weightKg: input.weightKg })
    .onDuplicateKeyUpdate({ set: { weightKg: input.weightKg, createdAt: new Date() } });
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
  if (!rows[0] || !isWithinEditWindow(rows[0].createdAt)) return false;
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
    .select({ createdAt: table.createdAt })
    .from(table)
    .where(and(eq(table.id, id), eq(table.clientId, clientId)))
    .limit(1);
  if (!rows[0] || !isWithinEditWindow(rows[0].createdAt)) return false;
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
  kind: "program" | "summary";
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
export async function addCoachAiRequest(coachId: number, kind: "program" | "summary"): Promise<number> {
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
  const [coach] = await db.select({ email: coaches.email }).from(coaches).where(eq(coaches.id, coachId)).limit(1);
  await db.transaction(async tx => {
    await deleteClientsData(tx, ids);
    await tx.delete(feedback).where(eq(feedback.coachId, coachId));
    await tx.delete(aiCoachUsage).where(eq(aiCoachUsage.coachId, coachId));
    // Their "Request beta access" details, if they came in through the landing page.
    if (coach) await tx.delete(accessRequests).where(eq(accessRequests.email, normalizeEmail(coach.email)));
    await tx.delete(coaches).where(eq(coaches.id, coachId));
  });
  return { clients: ids.length };
}

/* ------------------------------------------------------------------- roster stats */

export async function countClients(coachId: number, { realOnly = false } = {}): Promise<number> {
  const db = await requireDb();
  const rows = await db
    .select({ value: sql<number>`count(*)` })
    .from(clients)
    .where(realOnly ? and(eq(clients.coachId, coachId), eq(clients.isSample, false)) : eq(clients.coachId, coachId));
  return Number(rows[0]?.value ?? 0);
}

/* --------------------------------------------------------------- weekly value */

const WEEK_MS = 7 * DAY_MS;

/**
 * What CoachOS did for this coach in the last 7 days, from their real clients
 * only (sample clients never count). Everything is scoped to the coach.
 */
export async function weeklyValue(coachId: number, now = new Date()): Promise<WeeklyValue> {
  const db = await requireDb();
  const realClients = await db
    .select({ id: clients.id })
    .from(clients)
    .where(and(eq(clients.coachId, coachId), eq(clients.isSample, false)));
  const ids = realClients.map(row => row.id);
  const since = new Date(now.getTime() - WEEK_MS);
  const sinceDay = shiftIsoDays(todayIso(now), -6);

  // Requests over the daily allowance were refused, so they didn't produce a draft.
  const aiRows = await db
    .select({ value: sql<number>`coalesce(sum(least(${aiCoachUsage.requests}, ${AI_REQUESTS_PER_COACH_PER_DAY.program})), 0)` })
    .from(aiCoachUsage)
    .where(and(eq(aiCoachUsage.coachId, coachId), eq(aiCoachUsage.kind, "program"), gte(aiCoachUsage.day, sinceDay)));
  if (ids.length === 0) return { ...EMPTY_WEEK, aiProgramDrafts: Number(aiRows[0]?.value ?? 0) };

  const [checkInRows, programRows, weightRows, liftRows] = await Promise.all([
    db
      .select({ clientId: checkIns.clientId, flag: checkIns.flag, summary: checkIns.summary })
      .from(checkIns)
      .where(and(inArray(checkIns.clientId, ids), gte(checkIns.submittedAt, since))),
    db
      .select({ status: programs.status })
      .from(programs)
      .where(and(inArray(programs.clientId, ids), gte(programs.createdAt, since))),
    db
      .select({ clientId: bodyweightLogs.clientId })
      .from(bodyweightLogs)
      .where(and(inArray(bodyweightLogs.clientId, ids), gte(bodyweightLogs.createdAt, since))),
    db
      .select({ clientId: liftLogs.clientId })
      .from(liftLogs)
      .where(and(inArray(liftLogs.clientId, ids), gte(liftLogs.createdAt, since))),
  ]);

  const active = new Set([...checkInRows, ...weightRows, ...liftRows].map(row => row.clientId));
  return {
    checkIns: checkInRows.length,
    summarised: checkInRows.filter(row => !isSummaryPending(row.summary)).length,
    flagged: checkInRows.filter(row => row.flag === "attention").length,
    aiProgramDrafts: Number(aiRows[0]?.value ?? 0),
    programsSaved: programRows.length,
    programsAssigned: programRows.filter(row => row.status === "assigned").length,
    logEntries: weightRows.length + liftRows.length,
    activeClients: active.size,
    realClients: ids.length,
  };
}

/* ------------------------------------------------------------ client progress */

/** Calendar days (server time zone) of a client's check-ins, newest first. */
async function checkInDays(clientId: number): Promise<string[]> {
  const db = await requireDb();
  const rows = await db
    .select({ submittedAt: checkIns.submittedAt })
    .from(checkIns)
    .where(eq(checkIns.clientId, clientId))
    .orderBy(desc(checkIns.submittedAt))
    .limit(260);
  return rows.map(row => todayIso(new Date(row.submittedAt)));
}

/** Weeks in a row this client has checked in (for the check-in thank-you page). */
export async function checkInStreak(clientId: number): Promise<number> {
  return checkInStreakWeeks(await checkInDays(clientId));
}

/** A client's own progress for their private pages: streak, bests, bodyweight, training days. */
export async function getClientProgress(clientId: number): Promise<ClientProgress> {
  const db = await requireDb();
  const [days, lifts, first, latest] = await Promise.all([
    checkInDays(clientId),
    db
      .select({ exercise: liftLogs.exercise, weightKg: liftLogs.weightKg, reps: liftLogs.reps, loggedOn: liftLogs.loggedOn })
      .from(liftLogs)
      .where(eq(liftLogs.clientId, clientId))
      .orderBy(desc(liftLogs.loggedOn))
      .limit(3000),
    db
      .select({ loggedOn: bodyweightLogs.loggedOn, weightKg: bodyweightLogs.weightKg })
      .from(bodyweightLogs)
      .where(eq(bodyweightLogs.clientId, clientId))
      .orderBy(bodyweightLogs.loggedOn)
      .limit(1),
    db
      .select({ loggedOn: bodyweightLogs.loggedOn, weightKg: bodyweightLogs.weightKg })
      .from(bodyweightLogs)
      .where(eq(bodyweightLogs.clientId, clientId))
      .orderBy(desc(bodyweightLogs.loggedOn))
      .limit(1),
  ]);
  const weight = (row: { loggedOn: string; weightKg: unknown } | undefined) =>
    row ? { loggedOn: row.loggedOn, weightKg: Number(row.weightKg) } : null;
  return buildClientProgress({
    checkInDays: days,
    lifts: lifts.map(lift => ({ ...lift, weightKg: Number(lift.weightKg) })),
    firstWeight: weight(first[0]),
    latestWeight: weight(latest[0]),
  });
}

/* -------------------------------------------------------------- beta activity */

/** Has this coach already answered this survey (a feedback row with that page)? */
export async function hasAnsweredSurvey(coachId: number, page: string): Promise<boolean> {
  const db = await requireDb();
  const rows = await db
    .select({ id: feedback.id })
    .from(feedback)
    .where(and(eq(feedback.coachId, coachId), eq(feedback.page, page)))
    .limit(1);
  return rows.length > 0;
}

/**
 * Founder view: each coach's activity over the last 7 days from their real
 * clients only, with an Active / Slowing down / Not started status and their
 * pricing-survey answer. Counts only: no client names or check-in content.
 */
export async function coachActivity(now = new Date()): Promise<CoachActivity[]> {
  const db = await requireDb();
  const since = new Date(now.getTime() - 7 * DAY_MS);
  const sinceDay = shiftIsoDays(todayIso(now), -6);
  const realClient = and(eq(checkIns.clientId, clients.id), eq(clients.isSample, false));
  const [coachRows, clientCounts, checkInsAll, checkInsWeek, programsWeek, aiWeek, surveys] = await Promise.all([
    db
      .select({ id: coaches.id, name: coaches.name, email: coaches.email, createdAt: coaches.createdAt, lastSignedIn: coaches.lastSignedIn })
      .from(coaches)
      .where(eq(coaches.isDemo, false)),
    db
      .select({ coachId: clients.coachId, value: sql<number>`count(*)` })
      .from(clients)
      .where(eq(clients.isSample, false))
      .groupBy(clients.coachId),
    db
      .select({ coachId: clients.coachId, value: sql<number>`count(*)` })
      .from(checkIns)
      .innerJoin(clients, realClient)
      .groupBy(clients.coachId),
    db
      .select({ coachId: clients.coachId, value: sql<number>`count(*)` })
      .from(checkIns)
      .innerJoin(clients, realClient)
      .where(gte(checkIns.submittedAt, since))
      .groupBy(clients.coachId),
    db
      .select({ coachId: clients.coachId, value: sql<number>`count(*)` })
      .from(programs)
      .innerJoin(clients, and(eq(programs.clientId, clients.id), eq(clients.isSample, false)))
      .where(gte(programs.createdAt, since))
      .groupBy(clients.coachId),
    db
      .select({ coachId: aiCoachUsage.coachId, value: sql<number>`coalesce(sum(${aiCoachUsage.requests}), 0)` })
      .from(aiCoachUsage)
      .where(gte(aiCoachUsage.day, sinceDay))
      .groupBy(aiCoachUsage.coachId),
    db
      .select({ coachId: feedback.coachId, message: feedback.message, createdAt: feedback.createdAt })
      .from(feedback)
      .where(eq(feedback.page, PRICING_SURVEY_PAGE))
      .orderBy(desc(feedback.createdAt)),
  ]);
  const count = (rows: { coachId: number; value: unknown }[]) => new Map(rows.map(row => [row.coachId, Number(row.value)]));
  const [clientsBy, allBy, weekBy, programsBy, aiBy] = [clientCounts, checkInsAll, checkInsWeek, programsWeek, aiWeek].map(count);
  const surveyBy = new Map<number, PricingSurveyAnswer | null>();
  for (const row of surveys) if (!surveyBy.has(row.coachId)) surveyBy.set(row.coachId, parseSurveyMessage(row.message));

  return coachRows.map(coach => {
    const totals = {
      clients: clientsBy.get(coach.id) ?? 0,
      checkInsTotal: allBy.get(coach.id) ?? 0,
      checkInsLast7: weekBy.get(coach.id) ?? 0,
      programsLast7: programsBy.get(coach.id) ?? 0,
    };
    const { status, reason } = activityStatus({ lastSignedIn: new Date(coach.lastSignedIn), ...totals }, now);
    return {
      coachId: coach.id,
      name: coach.name,
      email: coach.email,
      joinedAt: new Date(coach.createdAt).toISOString(),
      lastSignedIn: new Date(coach.lastSignedIn).toISOString(),
      ...totals,
      aiRequestsLast7: aiBy.get(coach.id) ?? 0,
      status,
      statusReason: reason,
      survey: surveyBy.get(coach.id) ?? null,
    };
  });
}
