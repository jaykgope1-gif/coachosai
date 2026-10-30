import {
  boolean,
  customType,
  int,
  mysqlEnum,
  mysqlTable,
  text,
  timestamp,
  varchar,
} from "drizzle-orm/mysql-core";
import type { CheckInAnswers, ProgramDay, ProgressPoint } from "../shared/coach";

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

export type Coach = typeof coaches.$inferSelect;
export type BetaInviteRow = typeof betaInvites.$inferSelect;
export type ClientRow = typeof clients.$inferSelect;
export type CheckInRow = typeof checkIns.$inferSelect;
export type ProgramRow = typeof programs.$inferSelect;
export type WorkoutSessionRow = typeof workoutSessions.$inferSelect;
export type FeedbackRow = typeof feedback.$inferSelect;
