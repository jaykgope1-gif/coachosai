import {
  boolean,
  customType,
  decimal,
  index,
  int,
  mysqlEnum,
  mysqlTable,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from "drizzle-orm/mysql-core";
import type { CheckInAnswers, ProgramDay, ProgressPoint } from "../shared/coach";
import type { CheckInQuestion } from "../shared/checkInForm";

/** Accepts a JSON column value whether the driver already parsed it or returned text. */
export function parseJsonColumn<T>(value: unknown): T {
  return (typeof value === "string" ? JSON.parse(value) : value) as T;
}

/**
 * A `json` column that also works on MariaDB. MySQL returns JSON columns
 * already parsed, but MariaDB stores JSON as LONGTEXT and returns a string,
 * which crashed every reader of progress, answers and days. The SQL type is
 * still `json`, so this is not a schema change.
 */
const json = <T>(name: string) =>
  customType<{ data: T; driverData: string }>({
    dataType: () => "json",
    toDriver: value => JSON.stringify(value),
    fromDriver: value => parseJsonColumn<T>(value),
  })(name);

/** Formats a DATE column value as YYYY-MM-DD without shifting it across time zones. */
export function toDateOnly(value: unknown): string {
  if (value instanceof Date) {
    // mysql2 builds DATE values at local midnight, so read the local parts.
    const month = String(value.getMonth() + 1).padStart(2, "0");
    const day = String(value.getDate()).padStart(2, "0");
    return `${value.getFullYear()}-${month}-${day}`;
  }
  return String(value).slice(0, 10);
}

/** A calendar day ("2026-10-30") stored as SQL DATE, read back as the same string. */
const dateOnly = (name: string) =>
  customType<{ data: string; driverData: string }>({
    dataType: () => "date",
    toDriver: value => value,
    fromDriver: value => toDateOnly(value),
  })(name);

/**
 * Coaches are the application's only account type: a coach signs up with
 * email + password, and every row below is scoped to their own roster.
 */
export const coaches = mysqlTable("coaches", {
  id: int("id").autoincrement().primaryKey(),
  email: varchar("email", { length: 320 }).notNull().unique(),
  name: varchar("name", { length: 160 }).notNull(),
  /** scrypt digest: `scrypt$<saltHex>$<digestHex>` */
  passwordHash: varchar("passwordHash", { length: 255 }).notNull(),
  /** Server-only authorization flag for the single founder admin account. */
  isAdmin: boolean("isAdmin").notNull().default(false),
  /** Demo rows remain recoverable but are never visible to ordinary coaches. */
  isDemo: boolean("isDemo").notNull().default(false),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
  /**
   * Sessions issued before this moment are rejected: set by "Log out of all
   * devices", a password change, or a founder password reset.
   */
  sessionsValidAfter: timestamp("sessionsValidAfter"),
});

export const betaInvites = mysqlTable("betaInvites", {
  id: int("id").autoincrement().primaryKey(),
  code: varchar("code", { length: 64 }).notNull().unique(),
  label: varchar("label", { length: 160 }).notNull(),
  maxUses: int("maxUses").notNull().default(1),
  uses: int("uses").notNull().default(0),
  expiresAt: timestamp("expiresAt"),
  revokedAt: timestamp("revokedAt"),
  lastUsedAt: timestamp("lastUsedAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export const clients = mysqlTable("clients", {
  id: int("id").autoincrement().primaryKey(),
  coachId: int("coachId").notNull(),
  name: varchar("name", { length: 160 }).notNull(),
  email: varchar("email", { length: 320 }),
  /** Optional, international form ("+447700900123"), for WhatsApp reminders the coach sends themselves. */
  phone: varchar("phone", { length: 20 }),
  goal: varchar("goal", { length: 160 }).notNull(),
  experienceLevel: varchar("experienceLevel", { length: 40 }).notNull(),
  daysPerWeek: int("daysPerWeek").notNull(),
  equipment: varchar("equipment", { length: 255 }).notNull(),
  injuriesNotes: text("injuriesNotes").notNull(),
  focusLift: varchar("focusLift", { length: 80 }).notNull(),
  startWeightKg: int("startWeightKg").notNull(),
  currentWeightKg: int("currentWeightKg").notNull(),
  sessionsPlanned: int("sessionsPlanned").notNull(),
  sessionsCompleted: int("sessionsCompleted").notNull(),
  /** Consecutive missed weekly check-ins — feeds the at-risk rule. */
  missedCheckIns: int("missedCheckIns").notNull().default(0),
  progress: json<ProgressPoint[]>("progress").notNull(),
  /** Public, unguessable token behind the shareable client check-in link. */
  checkInToken: varchar("checkInToken", { length: 64 }).notNull().unique(),
  /** Set when the coach rotates this link; old URLs immediately stop working. */
  checkInRevokedAt: timestamp("checkInRevokedAt"),
  startedOn: timestamp("startedOn").defaultNow().notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  isSample: boolean("isSample").notNull().default(true),
});

export const checkIns = mysqlTable("checkIns", {
  id: int("id").autoincrement().primaryKey(),
  clientId: int("clientId").notNull(),
  submittedAt: timestamp("submittedAt").defaultNow().notNull(),
  answers: json<CheckInAnswers>("answers").notNull(),
  /** AI-generated 2–3 line summary (seeded rows carry sample text). */
  summary: text("summary").notNull(),
  flag: mysqlEnum("flag", ["ok", "attention"]).notNull().default("ok"),
  flagReason: text("flagReason").notNull(),
  source: mysqlEnum("source", ["sample", "form"]).notNull().default("sample"),
  isRead: boolean("isRead").notNull().default(false),
});

/** A coach's own check-in form. No row means the five default questions. */
export const checkInForms = mysqlTable("checkInForms", {
  coachId: int("coachId").primaryKey(),
  questions: json<CheckInQuestion[]>("questions").notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export const programs = mysqlTable("programs", {
  id: int("id").autoincrement().primaryKey(),
  clientId: int("clientId").notNull(),
  title: varchar("title", { length: 200 }).notNull(),
  summary: text("summary").notNull(),
  coachNotes: text("coachNotes").notNull(),
  days: json<ProgramDay[]>("days").notNull(),
  status: mysqlEnum("status", ["draft", "assigned"]).notNull().default("draft"),
  shareToken: varchar("shareToken", { length: 64 }).unique(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

/**
 * A coach's reusable program: saved from any program (or a draft), then used
 * to start a new program for another client without calling the AI.
 */
export const programTemplates = mysqlTable(
  "programTemplates",
  {
    id: int("id").autoincrement().primaryKey(),
    coachId: int("coachId").notNull(),
    name: varchar("name", { length: 120 }).notNull(),
    title: varchar("title", { length: 200 }).notNull(),
    summary: text("summary").notNull(),
    coachNotes: text("coachNotes").notNull(),
    days: json<ProgramDay[]>("days").notNull(),
    /** Comes with the sample roster; "Start fresh" removes it. */
    isSample: boolean("isSample").notNull().default(false),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => [index("programTemplates_coach").on(table.coachId)]
);

export const coachNotes = mysqlTable("coachNotes", {
  id: int("id").autoincrement().primaryKey(),
  clientId: int("clientId").notNull().unique(),
  body: text("body").notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export const workoutSessions = mysqlTable("workoutSessions", {
  id: int("id").autoincrement().primaryKey(),
  clientId: int("clientId").notNull(),
  performedAt: timestamp("performedAt").notNull(),
  name: varchar("name", { length: 160 }).notNull(),
  focus: varchar("focus", { length: 120 }).notNull(),
  volumeKg: int("volumeKg").notNull().default(0),
  status: mysqlEnum("status", ["completed", "missed"]).notNull().default("completed"),
  /** "sample" rows come with the example roster; "coach" rows the coach logged for the client. */
  source: mysqlEnum("source", ["sample", "coach"]).notNull().default("sample"),
  /** The assigned program day this session was (planned vs done), when the coach picked one. */
  programDayId: varchar("programDayId", { length: 64 }),
  note: varchar("note", { length: 300 }),
});

export const feedback = mysqlTable("feedback", {
  id: int("id").autoincrement().primaryKey(),
  coachId: int("coachId").notNull(),
  page: varchar("page", { length: 255 }).notNull(),
  message: text("message").notNull(),
  rating: int("rating"),
  device: varchar("device", { length: 400 }).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

/**
 * Client self-logging via their private link. One bodyweight entry per client
 * per day: logging again that day replaces it.
 */
export const bodyweightLogs = mysqlTable(
  "bodyweightLogs",
  {
    id: int("id").autoincrement().primaryKey(),
    clientId: int("clientId").notNull(),
    loggedOn: dateOnly("loggedOn").notNull(),
    weightKg: decimal("weightKg", { precision: 5, scale: 1, mode: "number" }).notNull(),
    /** Who entered it: the client through their link, or the coach (e.g. from a WhatsApp message). */
    enteredBy: mysqlEnum("enteredBy", ["client", "coach"]).notNull().default("client"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => [uniqueIndex("bodyweightLogs_client_day").on(table.clientId, table.loggedOn)]
);

export const liftLogs = mysqlTable(
  "liftLogs",
  {
    id: int("id").autoincrement().primaryKey(),
    clientId: int("clientId").notNull(),
    loggedOn: dateOnly("loggedOn").notNull(),
    exercise: varchar("exercise", { length: 80 }).notNull(),
    sets: int("sets").notNull(),
    reps: int("reps").notNull(),
    weightKg: decimal("weightKg", { precision: 5, scale: 1, mode: "number" }).notNull(),
    note: varchar("note", { length: 200 }),
    /** Who entered it: the client through their link, or the coach. Clients can't change coach entries. */
    enteredBy: mysqlEnum("enteredBy", ["client", "coach"]).notNull().default("client"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => [index("liftLogs_client_day").on(table.clientId, table.loggedOn)]
);

/**
 * Progress photos uploaded by a client through their private link. Only the
 * coach can view them, through short-lived signed links; files live in private
 * storage under random keys. A row with deleteRequestedAt set is waiting for
 * its stored files to be removed and is never shown.
 */
export const progressPhotos = mysqlTable(
  "progressPhotos",
  {
    id: int("id").autoincrement().primaryKey(),
    clientId: int("clientId").notNull(),
    storageKey: varchar("storageKey", { length: 200 }).notNull(),
    thumbKey: varchar("thumbKey", { length: 200 }).notNull(),
    takenOn: dateOnly("takenOn").notNull(),
    pose: mysqlEnum("pose", ["front", "side", "back", "other"]),
    width: int("width").notNull(),
    height: int("height").notNull(),
    bytes: int("bytes").notNull(),
    consentAt: timestamp("consentAt").notNull(),
    consentVersion: varchar("consentVersion", { length: 40 }).notNull(),
    uploadedAt: timestamp("uploadedAt").defaultNow().notNull(),
    deleteRequestedAt: timestamp("deleteRequestedAt"),
  },
  table => [index("progressPhotos_client_day").on(table.clientId, table.takenOn)]
);

/**
 * Daily AI usage totals, one row per day and kind, so the founder can watch
 * spending. Counts every request sent to the model (retries included).
 */
export const aiUsage = mysqlTable(
  "aiUsage",
  {
    id: int("id").autoincrement().primaryKey(),
    day: dateOnly("day").notNull(),
    kind: mysqlEnum("kind", ["program", "summary", "message"]).notNull(),
    calls: int("calls").notNull().default(0),
    failures: int("failures").notNull().default(0),
    inputTokens: int("inputTokens").notNull().default(0),
    outputTokens: int("outputTokens").notNull().default(0),
  },
  table => [uniqueIndex("aiUsage_day_kind").on(table.day, table.kind)]
);

/**
 * AI requests per coach per day (a program draft or a check-in summary, retries
 * included in one request). Kept in the database so the per-coach daily caps
 * hold across restarts and can't be reset by switching IP address. Summaries of
 * a client's public check-in count towards that client's coach.
 */
export const aiCoachUsage = mysqlTable(
  "aiCoachUsage",
  {
    id: int("id").autoincrement().primaryKey(),
    day: dateOnly("day").notNull(),
    coachId: int("coachId").notNull(),
    kind: mysqlEnum("kind", ["program", "summary", "message"]).notNull(),
    requests: int("requests").notNull().default(0),
  },
  table => [uniqueIndex("aiCoachUsage_day_coach_kind").on(table.day, table.coachId, table.kind)]
);

/**
 * What the coach did about a client in the weekly "This week" queue: done,
 * moved to next week, or not needed (with an optional note). The latest row
 * for a client in a week decides whether they're handled; older rows stay as
 * the client's history. `signals` keeps the reasons the coach was looking at.
 */
export const attentionActions = mysqlTable(
  "attentionActions",
  {
    id: int("id").autoincrement().primaryKey(),
    coachId: int("coachId").notNull(),
    clientId: int("clientId").notNull(),
    /** Monday of the week, server time zone. */
    weekStart: dateOnly("weekStart").notNull(),
    outcome: mysqlEnum("outcome", ["done", "snoozed", "dismissed"]).notNull(),
    note: varchar("note", { length: 500 }),
    signals: varchar("signals", { length: 500 }).notNull().default(""),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => [
    index("attentionActions_coach_week").on(table.coachId, table.weekStart),
    index("attentionActions_client").on(table.clientId, table.createdAt),
  ]
);

/** Binary column (the coach's small logo). */
const mediumBlob = (name: string) =>
  customType<{ data: Buffer; driverData: Buffer }>({
    dataType: () => "mediumblob",
    toDriver: value => value,
    fromDriver: value => (Buffer.isBuffer(value) ? value : Buffer.from(value as unknown as Uint8Array)),
  })(name);

/**
 * The coach's logo, shown on the pages their clients see. Re-encoded to a
 * small WebP on upload (see server/coachLogo.ts), so it's only a few KB.
 */
export const coachLogos = mysqlTable("coachLogos", {
  coachId: int("coachId").primaryKey(),
  image: mediumBlob("image").notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

/**
 * People who asked to join the beta from the landing page. Only the founder
 * (admin) can see them. One row per email; asking again changes nothing.
 */
export const betaSignups = mysqlTable("betaSignups", {
  id: int("id").autoincrement().primaryKey(),
  email: varchar("email", { length: 320 }).notNull().unique(),
  name: varchar("name", { length: 160 }),
  /** The consent wording they agreed to, by version. */
  consentVersion: varchar("consentVersion", { length: 40 }).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

/**
 * "Forgot password?" links. Only a SHA-256 hash of the token is stored; a
 * link works once, for 30 minutes, and asking again replaces older links.
 */
export const passwordResets = mysqlTable(
  "passwordResets",
  {
    id: int("id").autoincrement().primaryKey(),
    coachId: int("coachId").notNull(),
    tokenHash: varchar("tokenHash", { length: 64 }).notNull().unique(),
    expiresAt: timestamp("expiresAt").notNull(),
    usedAt: timestamp("usedAt"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => [index("passwordResets_coach").on(table.coachId)]
);

/**
 * Sessions ended with "Log out" before they expired. A session token carries a
 * random id (sid); a listed sid is refused. Rows can go once the token expires.
 */
export const revokedSessions = mysqlTable("revokedSessions", {
  sid: varchar("sid", { length: 64 }).primaryKey(),
  expiresAt: timestamp("expiresAt").notNull(),
});

export type Coach = typeof coaches.$inferSelect;
export type BetaInviteRow = typeof betaInvites.$inferSelect;
export type ClientRow = typeof clients.$inferSelect;
export type CheckInRow = typeof checkIns.$inferSelect;
export type ProgramRow = typeof programs.$inferSelect;
export type WorkoutSessionRow = typeof workoutSessions.$inferSelect;
export type FeedbackRow = typeof feedback.$inferSelect;
export type BodyweightLogRow = typeof bodyweightLogs.$inferSelect;
export type LiftLogRow = typeof liftLogs.$inferSelect;
export type ProgressPhotoRow = typeof progressPhotos.$inferSelect;
export type AttentionActionRow = typeof attentionActions.$inferSelect;
export type ProgramTemplateRow = typeof programTemplates.$inferSelect;
