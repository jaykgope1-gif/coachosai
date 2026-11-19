import { describe, expect, it } from "vitest";
import { buildClientProgress, checkInStreakWeeks, mondayOf, personalBests } from "./clientProgress";

describe("check-in streak", () => {
  // Thursday 19 Nov 2026; weeks start Mon 16, 9, 2 Nov, 26 Oct.
  const today = "2026-11-19";
  it("finds Monday", () => {
    expect(mondayOf("2026-11-19")).toBe("2026-11-16");
    expect(mondayOf("2026-11-16")).toBe("2026-11-16");
    expect(mondayOf("2026-11-22")).toBe("2026-11-16");
  });
  it("counts consecutive weeks including this one", () => {
    expect(checkInStreakWeeks(["2026-11-18", "2026-11-12", "2026-11-03", "2026-10-20"], today)).toBe(3);
  });
  it("keeps the streak alive while this week's check-in is still to come", () => {
    expect(checkInStreakWeeks(["2026-11-13", "2026-11-05"], today)).toBe(2);
  });
  it("counts two check-ins in one week once", () => {
    expect(checkInStreakWeeks(["2026-11-17", "2026-11-18"], today)).toBe(1);
  });
  it("is 0 after a missed week", () => {
    expect(checkInStreakWeeks(["2026-11-04"], today)).toBe(0);
    expect(checkInStreakWeeks([], today)).toBe(0);
  });
});

describe("personal bests", () => {
  const lift = (exercise: string, weightKg: number, loggedOn: string, reps = 5) => ({ exercise, weightKg, reps, loggedOn });
  it("keeps the heaviest per exercise, ignoring case and spacing, newest best first", () => {
    const bests = personalBests([
      lift("Back squat", 90, "2026-11-01"),
      lift("back  squat", 100, "2026-11-15", 3),
      lift("Back squat", 95, "2026-11-18"),
      lift("Bench press", 60, "2026-11-10"),
      lift("Push-up", 0, "2026-11-18", 20),
    ]);
    expect(bests).toEqual([
      { exercise: "Back squat", weightKg: 100, reps: 3, loggedOn: "2026-11-15" },
      { exercise: "Bench press", weightKg: 60, reps: 5, loggedOn: "2026-11-10" },
    ]);
  });
});

describe("buildClientProgress", () => {
  it("states bodyweight change neutrally and counts training days in the last 30", () => {
    const progress = buildClientProgress({
      checkInDays: ["2026-11-18"],
      lifts: [
        { exercise: "Squat", weightKg: 80, reps: 5, loggedOn: "2026-11-18" },
        { exercise: "Row", weightKg: 50, reps: 8, loggedOn: "2026-11-18" },
        { exercise: "Squat", weightKg: 75, reps: 5, loggedOn: "2026-11-11" },
        { exercise: "Squat", weightKg: 70, reps: 5, loggedOn: "2026-09-01" },
      ],
      firstWeight: { loggedOn: "2026-10-01", weightKg: 84 },
      latestWeight: { loggedOn: "2026-11-18", weightKg: 82.4 },
      today: "2026-11-19",
    });
    expect(progress.trainingDaysLast30).toBe(2);
    expect(progress.bodyweight).toEqual({ latestKg: 82.4, changeKg: -1.6, sinceDay: "2026-10-01" });
    expect(progress.checkInsTotal).toBe(1);
  });
  it("shows just the latest weight when there's only one entry", () => {
    const progress = buildClientProgress({ checkInDays: [], lifts: [], firstWeight: { loggedOn: "2026-11-18", weightKg: 70 }, latestWeight: { loggedOn: "2026-11-18", weightKg: 70 }, today: "2026-11-19" });
    expect(progress.bodyweight).toEqual({ latestKg: 70, changeKg: null, sinceDay: null });
  });
});
