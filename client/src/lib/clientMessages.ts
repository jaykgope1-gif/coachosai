import { parseDay } from "./format";

/**
 * Ready-made WhatsApp messages a coach sends to clients: no AI, so they're
 * instant and free, and the coach can edit them before sending. Links are the
 * client's own private links.
 */

const firstNameOf = (name: string) => name.trim().split(/\s+/)[0] || "there";

export function checkInLinkFor(token: string, origin = window.location.origin): string {
  return `${origin}/check-in/${token}`;
}

export function logLinkFor(token: string, origin = window.location.origin): string {
  return `${origin}/log/${token}`;
}

/** Sent right after a client is added: who this is from, what the two links are, and when to use them. */
export function welcomeMessage(input: { clientName: string; coachName: string; checkInLink: string; logLink: string }): string {
  const coach = firstNameOf(input.coachName);
  return [
    `Hi ${firstNameOf(input.clientName)}, welcome! 👋 It's ${coach}. I'll use these two private links to keep track of your training (they're just for you, so please don't share them):`,
    "",
    "Weekly check-in, about a minute, once a week:",
    input.checkInLink,
    "",
    "Training log, for your bodyweight and lifts:",
    input.logLink,
    "",
    "Save this message so you can find them again. Any questions, just reply here.",
  ].join("\n");
}

/** The weekly nudge to check in; a gentler first-time version for clients who never have. */
export function reminderMessage(input: { clientName: string; checkInLink: string; firstTime: boolean }): string {
  const name = firstNameOf(input.clientName);
  return input.firstTime
    ? `Hi ${name}, when you have a minute, here's your first weekly check-in. Five quick questions so I can plan your training:\n${input.checkInLink}`
    : `Hi ${name}, quick reminder to do this week's check-in. It takes about a minute:\n${input.checkInLink}`;
}

/** Monday 00:00 of the week containing `now`, in the coach's own time zone. */
export function startOfWeek(now = new Date()): Date {
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  return monday;
}

/** YYYY-MM-DD of this week's Monday: the key for "reminded this week". */
export function weekKey(now = new Date()): string {
  const monday = startOfWeek(now);
  return `${monday.getFullYear()}-${String(monday.getMonth() + 1).padStart(2, "0")}-${String(monday.getDate()).padStart(2, "0")}`;
}

/**
 * Real clients who haven't checked in since Monday, the ones to remind:
 * never checked in first, then the longest quiet. Sample clients never count.
 */
export function dueForCheckIn<T extends { name: string; isSample: boolean; lastCheckInAt: string | null }>(clients: T[], now = new Date()): T[] {
  const monday = startOfWeek(now).getTime();
  return clients
    .filter(client => !client.isSample && (!client.lastCheckInAt || parseDay(client.lastCheckInAt).getTime() < monday))
    .sort((a, b) => {
      if (!a.lastCheckInAt || !b.lastCheckInAt) return (a.lastCheckInAt ? 1 : 0) - (b.lastCheckInAt ? 1 : 0) || a.name.localeCompare(b.name);
      return a.lastCheckInAt.localeCompare(b.lastCheckInAt) || a.name.localeCompare(b.name);
    });
}

const REMINDED_KEY = "coachos.reminded";

/** Clients reminded this week on this device (so the list shows ticks as the coach works through it). */
export function remindedThisWeek(now = new Date()): Set<number> {
  try {
    const saved = JSON.parse(window.localStorage.getItem(REMINDED_KEY) ?? "{}") as { week?: string; ids?: number[] };
    return new Set(saved.week === weekKey(now) && Array.isArray(saved.ids) ? saved.ids : []);
  } catch {
    return new Set();
  }
}

export function markReminded(clientId: number, now = new Date()): Set<number> {
  const ids = remindedThisWeek(now);
  ids.add(clientId);
  try {
    window.localStorage.setItem(REMINDED_KEY, JSON.stringify({ week: weekKey(now), ids: [...ids] }));
  } catch {
    // Storage blocked: ticks just won't survive a reload.
  }
  return ids;
}
