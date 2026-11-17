import type { PlannedDayStatus, PlannedVsDone, ProgramDay, WeekProgress } from "@shared/coach";
import { sameExercise, shiftIsoDays, todayIso, weekStart } from "./logs";

/**
 * Planned vs done: the assigned program's days against the days the client
 * logged lifts. A logged day counts as a program day when it shares at least
 * one exercise with it; each logged day is matched to the program day it
 * shares the most exercises with (program order breaks ties). Pure: no database.
 */

export type LoggedLift = { loggedOn: string; exercise: string };
/** A session the coach logged for the client (e.g. from a WhatsApp message). */
export type LoggedSession = { performedOn: string; programDayId: string | null; status: "completed" | "missed" };

const WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

/** 0 (Monday) – 6 (Sunday) when a day label names a weekday ("Monday", "Tue · Upper"), else null. */
export function weekdayOf(label: string): number | null {
  const match = label
    .toLowerCase()
    .match(/\b(monday|mon|tuesday|tues|tue|wednesday|wed|thursday|thurs|thu|friday|fri|saturday|sat|sunday|sun)\b/);
  return match ? WEEKDAYS.indexOf(match[1].slice(0, 3)) : null;
}

function dayLabel(day: ProgramDay): string {
  const focus = day.focus.trim();
  return focus && focus.toLowerCase() !== day.day.trim().toLowerCase() ? `${day.day} · ${focus}` : day.day;
}

function daysFrom(startIso: string, endIso: string): number {
  const [y1, m1, d1] = startIso.split("-").map(Number);
  const [y2, m2, d2] = endIso.split("-").map(Number);
  return Math.round((new Date(y2, m2 - 1, d2).getTime() - new Date(y1, m1 - 1, d1).getTime()) / 86_400_000);
}

export function weekProgress(
  days: ProgramDay[],
  lifts: LoggedLift[],
  start: string,
  today: string,
  sessions: LoggedSession[] = []
): WeekProgress {
  const end = shiftIsoDays(start, 6);
  const inWeek = (date: string) => date >= start && date <= end;
  const matched = new Map<string, string>();
  const otherSessions: string[] = [];

  // Sessions the coach logged against a program day count for that day first;
  // other completed sessions are "other sessions". Lifts on those dates aren't matched again.
  const sessionDates = new Set<string>();
  for (const session of [...sessions].filter(s => inWeek(s.performedOn) && s.status === "completed").sort((a, b) => a.performedOn.localeCompare(b.performedOn))) {
    sessionDates.add(session.performedOn);
    const day = days.find(candidate => candidate.id === session.programDayId);
    if (day && !matched.has(day.id)) matched.set(day.id, session.performedOn);
    else if (!otherSessions.includes(session.performedOn)) otherSessions.push(session.performedOn);
  }

  const byDate = new Map<string, string[]>();
  for (const lift of lifts) {
    if (!inWeek(lift.loggedOn) || sessionDates.has(lift.loggedOn)) continue;
    byDate.set(lift.loggedOn, [...(byDate.get(lift.loggedOn) ?? []), lift.exercise]);
  }

  for (const date of [...byDate.keys()].sort()) {
    const logged = byDate.get(date)!;
    let best: { id: string; overlap: number } | null = null;
    for (const day of days) {
      if (matched.has(day.id)) continue;
      const overlap = day.exercises.filter(exercise => logged.some(name => sameExercise(name, exercise.name))).length;
      if (overlap > 0 && (!best || overlap > best.overlap)) best = { id: day.id, overlap };
    }
    if (best) matched.set(best.id, date);
    else otherSessions.push(date);
  }

  const complete = today > end;
  const todayIndex = complete ? 7 : Math.max(0, daysFrom(start, today));
  const result = days.map(day => {
    const loggedOn = matched.get(day.id) ?? null;
    let status: PlannedDayStatus = "not_yet";
    if (loggedOn) status = "done";
    else if (complete) status = "missed";
    else {
      // A day named after a weekday that has already passed this week is missed.
      const weekday = weekdayOf(day.day);
      if (weekday !== null && weekday < todayIndex) status = "missed";
    }
    return { id: day.id, label: dayLabel(day), status, loggedOn };
  });

  return { weekStart: start, complete, planned: days.length, done: matched.size, days: result, otherSessions: otherSessions.sort() };
}

/**
 * This week so far and last week (complete) for a client's assigned program.
 * `lifts` should cover at least the last two weeks. Null without a program.
 */
export function plannedVsDone(
  program: { days: ProgramDay[]; assignedAt: Date } | null,
  lifts: LoggedLift[],
  now = new Date(),
  sessions: LoggedSession[] = []
): PlannedVsDone | null {
  if (!program || program.days.length === 0) return null;
  const today = todayIso(now);
  const thisStart = weekStart(today);
  const lastStart = shiftIsoDays(thisStart, -7);
  // Last week only counts when the program was already there when it started.
  const assignedOn = todayIso(program.assignedAt);
  return {
    thisWeek: weekProgress(program.days, lifts, thisStart, today, sessions),
    lastWeek: assignedOn <= lastStart ? weekProgress(program.days, lifts, lastStart, today, sessions) : null,
    logsTraining:
      lifts.some(lift => lift.loggedOn >= shiftIsoDays(today, -28)) ||
      sessions.some(session => session.performedOn >= shiftIsoDays(today, -28)),
  };
}
