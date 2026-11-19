import { STATUS_LABEL, type ClientStatus, type ClientSummary } from "@shared/coach";

const DAY_MS = 1000 * 60 * 60 * 24;

export function initials(name: string): string {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map(part => part[0]?.toUpperCase() ?? "")
    .join("");
}

/**
 * Reads a moment ("2026-11-19T18:30:00.000Z") or a calendar day ("2026-11-19").
 * A calendar day means that day where the reader is, not midnight in London:
 * `new Date("2026-11-19")` would show as the 18th anywhere west of UTC.
 */
export function parseDay(iso: string): Date {
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return day ? new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3])) : new Date(iso);
}

/** Whole calendar days between two moments, in the reader's time zone. */
function calendarDaysBetween(earlier: Date, later: Date): number {
  const start = new Date(earlier.getFullYear(), earlier.getMonth(), earlier.getDate());
  const end = new Date(later.getFullYear(), later.getMonth(), later.getDate());
  return Math.round((end.getTime() - start.getTime()) / DAY_MS);
}

/** "Today", "Yesterday", "3 days ago", "2 weeks ago": by calendar day, so 9pm yesterday is "Yesterday". */
export function relativeDays(iso: string | null, now = new Date()): string {
  if (!iso) return "Never";
  const days = Math.max(0, calendarDaysBetween(parseDay(iso), now));
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days} days ago`;
  const weeks = Math.floor(days / 7);
  return weeks === 1 ? "1 week ago" : `${weeks} weeks ago`;
}

export function shortDate(iso: string): string {
  return parseDay(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

export function flagLabel(flag: "ok" | "attention"): string {
  return flag === "attention" ? "Needs a look" : "All good";
}

export const AWAITING_FIRST_CHECK_IN = "Waiting for first check-in";

/** "75%", or "—" before the first check-in, when there is nothing to measure yet. */
export function adherenceLabel(client: Pick<ClientSummary, "awaitingFirstCheckIn" | "weeklyAdherence">): string {
  return client.awaitingFirstCheckIn ? "—" : `${client.weeklyAdherence}%`;
}

/** "2/4", or "—" before the first check-in. */
export function sessionsLabel(client: { awaitingFirstCheckIn: boolean; sessionsCompleted: number; sessionsPlanned: number }): string {
  return client.awaitingFirstCheckIn ? "—" : `${client.sessionsCompleted}/${client.sessionsPlanned}`;
}

/** Average adherence of the clients who have checked in; null when nobody has yet. */
export function averageAdherence(clients: Pick<ClientSummary, "awaitingFirstCheckIn" | "weeklyAdherence">[]): number | null {
  const measured = clients.filter(client => !client.awaitingFirstCheckIn);
  if (measured.length === 0) return null;
  return Math.round(measured.reduce((total, client) => total + client.weeklyAdherence, 0) / measured.length);
}

export { STATUS_LABEL };
export type { ClientStatus };
