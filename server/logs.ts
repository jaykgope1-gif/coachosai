import { z } from "zod";
import type { ProgressPoint } from "@shared/coach";

/**
 * Client self-logging rules shared by the public /log/:token API and tests.
 * Everything here is pure: no database, no request.
 */

/** Clients may edit or delete their own entries for this long; older ones are locked. */
export const CLIENT_EDIT_WINDOW_MS = 24 * 60 * 60 * 1000;
/** Hard cap on new entries per client per day, on top of the per-link rate limit. */
export const MAX_ENTRIES_PER_CLIENT_PER_DAY = 200;
/** How far back a client may date an entry. */
export const MAX_BACKDATE_DAYS = 60;
/** How much history the client's own page shows. */
export const CLIENT_HISTORY_DAYS = 30;

export const NOTE_PRIVACY_MESSAGE =
  "Please keep notes to training only: no phone numbers, emails, ID numbers or medical details.";

const EMAIL_PATTERN = /[^\s@]+@[^\s@]+\.[^\s@]+/;
/** Seven or more digits, allowing spaces, dashes, dots, brackets and a leading +. */
const PHONE_PATTERN = /\+?\d[\d\s().-]{5,}\d/;

/** True when a note looks like it contains an email address or phone number. */
export function noteLooksPersonal(note: string): boolean {
  if (EMAIL_PATTERN.test(note)) return true;
  const phone = note.match(PHONE_PATTERN);
  return Boolean(phone && phone[0].replace(/\D/g, "").length >= 7);
}

/** Today's date as YYYY-MM-DD in the server's local time. */
export function todayIso(now = new Date()): string {
  return isoDay(now);
}

function isoDay(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

/** Adds (or subtracts) whole days to a YYYY-MM-DD date. */
export function shiftIsoDays(iso: string, days: number): string {
  return shiftDays(iso, days);
}

function shiftDays(iso: string, days: number): string {
  const [year, month, day] = iso.split("-").map(Number);
  return isoDay(new Date(year, month - 1, day + days));
}

/**
 * A logging date must be a real calendar day, no later than tomorrow (time
 * zones) and no earlier than MAX_BACKDATE_DAYS ago.
 */
export function isAllowedLogDate(iso: string, now = new Date()): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const [year, month, day] = iso.split("-").map(Number);
  const parsed = new Date(year, month - 1, day);
  if (parsed.getFullYear() !== year || parsed.getMonth() !== month - 1 || parsed.getDate() !== day) {
    return false;
  }
  const today = todayIso(now);
  return iso <= shiftDays(today, 1) && iso >= shiftDays(today, -MAX_BACKDATE_DAYS);
}

/** Weights are stored to 0.1 kg. */
function roundTenth(value: number): number {
  return Math.round(value * 10) / 10;
}

export const logDate = z
  .string()
  .refine(value => isAllowedLogDate(value), {
    message: `Choose a date from the last ${MAX_BACKDATE_DAYS} days.`,
  });

export const bodyweightInputSchema = z.object({
  loggedOn: logDate,
  weightKg: z
    .number()
    .min(25, "Bodyweight must be between 25 and 300 kg.")
    .max(300, "Bodyweight must be between 25 and 300 kg.")
    .transform(roundTenth),
});

export const liftInputSchema = z.object({
  loggedOn: logDate,
  exercise: z
    .string()
    .trim()
    .min(2, "Name the exercise (at least 2 characters).")
    .max(80, "Keep the exercise name under 80 characters."),
  sets: z.number().int().min(1, "Sets must be 1 to 20.").max(20, "Sets must be 1 to 20."),
  reps: z.number().int().min(1, "Reps must be 1 to 100.").max(100, "Reps must be 1 to 100."),
  weightKg: z
    .number()
    .min(0, "Weight can't be negative.")
    .max(500, "Weight must be 500 kg or less.")
    .transform(roundTenth),
  note: z
    .string()
    .trim()
    .max(200, "Keep the note under 200 characters.")
    .refine(value => !noteLooksPersonal(value), { message: NOTE_PRIVACY_MESSAGE })
    .optional()
    .transform(value => (value ? value : null)),
});

export type BodyweightInput = z.infer<typeof bodyweightInputSchema>;
export type LiftInput = z.infer<typeof liftInputSchema>;

/** Whether a client may still edit or delete an entry they created. */
export function isWithinEditWindow(createdAt: Date, now = new Date()): boolean {
  return now.getTime() - new Date(createdAt).getTime() <= CLIENT_EDIT_WINDOW_MS;
}

/** Exercise names match ignoring case and extra spaces ("Back  squat" = "back squat"). */
export function sameExercise(a: string, b: string): boolean {
  const normalise = (value: string) => value.trim().replace(/\s+/g, " ").toLowerCase();
  return normalise(a) === normalise(b);
}

/** Monday of the week containing `now`, as YYYY-MM-DD in the server's time zone. */
export function weekStartIso(now = new Date()): string {
  return weekStart(todayIso(now));
}

/** Monday of the week containing an ISO day. */
export function weekStart(iso: string): string {
  const [year, month, day] = iso.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  const offset = (date.getDay() + 6) % 7; // Monday = 0
  return isoDay(new Date(year, month - 1, day - offset));
}

function weekLabel(mondayIso: string): string {
  const [year, month, day] = mondayIso.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

/**
 * One chart point per week that has any log: the latest bodyweight that week,
 * and the heaviest weight logged that week for the client's key lift. Weeks
 * missing one of the two carry null so the chart can skip that value.
 */
export function buildProgressFromLogs(
  bodyweights: { loggedOn: string; weightKg: number }[],
  lifts: { loggedOn: string; exercise: string; weightKg: number }[],
  focusLift: string,
  maxWeeks = 12
): ProgressPoint[] {
  const weeks = new Map<string, { weight: { day: string; kg: number } | null; lift: number | null }>();
  const week = (iso: string) => {
    const key = weekStart(iso);
    if (!weeks.has(key)) weeks.set(key, { weight: null, lift: null });
    return weeks.get(key)!;
  };

  for (const entry of bodyweights) {
    const bucket = week(entry.loggedOn);
    if (!bucket.weight || entry.loggedOn >= bucket.weight.day) {
      bucket.weight = { day: entry.loggedOn, kg: entry.weightKg };
    }
  }
  for (const entry of lifts) {
    if (!sameExercise(entry.exercise, focusLift)) continue;
    const bucket = week(entry.loggedOn);
    bucket.lift = Math.max(bucket.lift ?? 0, entry.weightKg);
  }

  return Array.from(weeks.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-maxWeeks)
    .map(([monday, bucket]) => ({
      label: weekLabel(monday),
      weightKg: bucket.weight?.kg ?? null,
      liftKg: bucket.lift,
    }));
}
