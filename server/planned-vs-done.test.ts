import { describe, expect, it } from "vitest";
import type { ProgramDay } from "@shared/coach";
import { plannedVsDone, weekProgress, weekdayOf } from "./plannedVsDone";

const day = (id: string, label: string, focus: string, exercises: string[]): ProgramDay => ({
  id,
  day: label,
  focus,
  exercises: exercises.map((name, index) => ({ id: `${id}-${index}`, name, sets: 3, reps: "8", notes: "" })),
});
const program = [
  day("d1", "Day 1", "Upper", ["Bench press", "Barbell row"]),
  day("d2", "Day 2", "Lower", ["Back squat", "Romanian deadlift"]),
  day("d3", "Day 3", "Full body", ["Deadlift", "Overhead press"]),
];
const lift = (loggedOn: string, exercise: string) => ({ loggedOn, exercise });

describe("planned vs done for one week", () => {
  it("matches each logged day to the program day it shares the most exercises with", () => {
    const week = weekProgress(
      program,
      [lift("2026-11-09", "bench press"), lift("2026-11-09", "Barbell Row"), lift("2026-11-11", "Back squat"), lift("2026-11-12", "Bicep curl")],
      "2026-11-09",
      "2026-11-18"
    );
    expect(week).toMatchObject({ complete: true, planned: 3, done: 2, otherSessions: ["2026-11-12"] });
    expect(week.days.map(d => [d.label, d.status, d.loggedOn])).toEqual([
      ["Day 1 · Upper", "done", "2026-11-09"],
      ["Day 2 · Lower", "done", "2026-11-11"],
      ["Day 3 · Full body", "missed", null],
    ]);
  });

  it("doesn't count one logged day twice, and ignores logs outside the week", () => {
    const week = weekProgress(program, [lift("2026-11-08", "Deadlift"), lift("2026-11-10", "Deadlift"), lift("2026-11-10", "Overhead press"), lift("2026-11-16", "Deadlift")], "2026-11-09", "2026-11-18");
    expect(week.done).toBe(1);
    expect(week.days[2].status).toBe("done");
  });

  it("during the week, generic days are 'not yet' and named weekdays that have passed are missed", () => {
    const named = [day("m", "Monday", "Upper", ["Bench press"]), day("t", "Thursday", "Lower", ["Back squat"]), day("s", "Sat", "", ["Deadlift"])];
    const wednesday = "2026-11-18";
    expect(weekProgress(named, [], "2026-11-16", wednesday).days.map(d => d.status)).toEqual(["missed", "not_yet", "not_yet"]);
    expect(weekProgress(program, [], "2026-11-16", wednesday).days.map(d => d.status)).toEqual(["not_yet", "not_yet", "not_yet"]);
  });

  it("reads weekday names from labels", () => {
    expect(weekdayOf("Monday")).toBe(0);
    expect(weekdayOf("Day 4 – Fri")).toBe(4);
    expect(weekdayOf("Sunday long run")).toBe(6);
    expect(weekdayOf("Day 2")).toBeNull();
    expect(weekdayOf("Monster circuit")).toBeNull();
  });
});

describe("planned vs done for a client", () => {
  const now = new Date(2026, 10, 18, 12); // Wednesday 18 Nov 2026

  it("gives last week and this week so far", () => {
    const result = plannedVsDone({ days: program, assignedAt: new Date(2026, 9, 1) }, [lift("2026-11-10", "Back squat"), lift("2026-11-16", "Bench press")], now)!;
    expect(result.lastWeek).toMatchObject({ weekStart: "2026-11-09", done: 1, complete: true });
    expect(result.thisWeek).toMatchObject({ weekStart: "2026-11-16", done: 1, complete: false });
    expect(result.logsTraining).toBe(true);
  });

  it("leaves out last week when the program came later, and says when the client doesn't log", () => {
    const result = plannedVsDone({ days: program, assignedAt: new Date(2026, 10, 12) }, [], now)!;
    expect(result.lastWeek).toBeNull();
    expect(result.logsTraining).toBe(false);
  });

  it("is null without a program", () => {
    expect(plannedVsDone(null, [], now)).toBeNull();
    expect(plannedVsDone({ days: [], assignedAt: now }, [], now)).toBeNull();
  });
});

describe("sessions the coach logged", () => {
  it("count for the program day the coach picked, and other sessions as extras", () => {
    const week = weekProgress(
      program,
      [lift("2026-11-11", "Back squat")],
      "2026-11-09",
      "2026-11-18",
      [
        { performedOn: "2026-11-10", programDayId: "d3", status: "completed" },
        { performedOn: "2026-11-11", programDayId: "d1", status: "completed" },
        { performedOn: "2026-11-13", programDayId: null, status: "completed" },
        { performedOn: "2026-11-14", programDayId: "d2", status: "missed" },
      ]
    );
    // d3 and d1 from the coach's sessions; the 11th's squat isn't matched again because a session covers that day.
    expect(week.days.map(d => [d.id, d.status, d.loggedOn])).toEqual([
      ["d1", "done", "2026-11-11"],
      ["d2", "missed", null],
      ["d3", "done", "2026-11-10"],
    ]);
    expect(week.otherSessions).toEqual(["2026-11-13"]);
  });

  it("make a client who only reports to the coach count as logging training", () => {
    const now = new Date(2026, 10, 18, 12);
    const result = plannedVsDone({ days: program, assignedAt: new Date(2026, 9, 1) }, [], now, [{ performedOn: "2026-11-16", programDayId: "d1", status: "completed" }])!;
    expect(result.logsTraining).toBe(true);
    expect(result.thisWeek.done).toBe(1);
  });
});
