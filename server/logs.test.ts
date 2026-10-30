import { describe, expect, it } from "vitest";
import { toDateOnly } from "../drizzle/schema";
import {
  bodyweightInputSchema,
  buildProgressFromLogs,
  isAllowedLogDate,
  isWithinEditWindow,
  liftInputSchema,
  noteLooksPersonal,
  sameExercise,
} from "./logs";

const now = new Date(2026, 9, 30, 12, 0, 0); // 30 Oct 2026, local noon

describe("log dates", () => {
  it("accepts today, tomorrow (time zones) and up to 60 days back", () => {
    expect(isAllowedLogDate("2026-10-30", now)).toBe(true);
    expect(isAllowedLogDate("2026-10-31", now)).toBe(true);
    expect(isAllowedLogDate("2026-08-31", now)).toBe(true);
  });
  it("rejects the future, very old dates and impossible days", () => {
    expect(isAllowedLogDate("2026-11-01", now)).toBe(false);
    expect(isAllowedLogDate("2026-08-30", now)).toBe(false);
    expect(isAllowedLogDate("2026-02-30", now)).toBe(false);
    expect(isAllowedLogDate("30/10/2026", now)).toBe(false);
  });
  it("reads a DATE column without shifting the day", () => {
    expect(toDateOnly(new Date(2026, 9, 30))).toBe("2026-10-30");
    expect(toDateOnly("2026-10-30")).toBe("2026-10-30");
  });
});

describe("input checks", () => {
  const today = new Date();
  const iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;

  it("keeps bodyweight between 25 and 300 kg and rounds to 0.1 kg", () => {
    expect(bodyweightInputSchema.parse({ loggedOn: iso, weightKg: 82.46 }).weightKg).toBe(82.5);
    expect(bodyweightInputSchema.safeParse({ loggedOn: iso, weightKg: 0 }).success).toBe(false);
    expect(bodyweightInputSchema.safeParse({ loggedOn: iso, weightKg: -70 }).success).toBe(false);
    expect(bodyweightInputSchema.safeParse({ loggedOn: iso, weightKg: 301 }).success).toBe(false);
  });

  it("checks lift ranges and allows 0 kg for bodyweight moves", () => {
    const lift = { loggedOn: iso, exercise: "Pull-up", sets: 3, reps: 8, weightKg: 0 };
    expect(liftInputSchema.safeParse(lift).success).toBe(true);
    expect(liftInputSchema.safeParse({ ...lift, weightKg: -5 }).success).toBe(false);
    expect(liftInputSchema.safeParse({ ...lift, sets: 0 }).success).toBe(false);
    expect(liftInputSchema.safeParse({ ...lift, reps: 101 }).success).toBe(false);
    expect(liftInputSchema.safeParse({ ...lift, weightKg: 501 }).success).toBe(false);
    expect(liftInputSchema.safeParse({ ...lift, exercise: " " }).success).toBe(false);
    expect(liftInputSchema.parse({ ...lift, note: "" }).note).toBeNull();
  });

  it("rejects notes with an email address or phone number", () => {
    expect(noteLooksPersonal("Felt strong, last rep slow")).toBe(false);
    expect(noteLooksPersonal("Used the 20 kg bar, 3x5")).toBe(false);
    expect(noteLooksPersonal("email me at sam@example.com")).toBe(true);
    expect(noteLooksPersonal("call 082 555 1234")).toBe(true);
    expect(noteLooksPersonal("+27 (82) 555-1234")).toBe(true);
    const iso2 = iso;
    expect(
      liftInputSchema.safeParse({ loggedOn: iso2, exercise: "Squat", sets: 3, reps: 5, weightKg: 100, note: "text 0825551234" })
        .success
    ).toBe(false);
  });
});

describe("edit window", () => {
  it("lets clients fix entries for 24 hours, then locks them", () => {
    expect(isWithinEditWindow(new Date(now.getTime() - 23 * 3600_000), now)).toBe(true);
    expect(isWithinEditWindow(new Date(now.getTime() - 25 * 3600_000), now)).toBe(false);
  });
});

describe("progress chart from logs", () => {
  it("makes one point per week: latest bodyweight and heaviest key lift", () => {
    const points = buildProgressFromLogs(
      [
        { loggedOn: "2026-10-19", weightKg: 82 },
        { loggedOn: "2026-10-22", weightKg: 81.5 },
        { loggedOn: "2026-10-27", weightKg: 81.2 },
      ],
      [
        { loggedOn: "2026-10-20", exercise: "back squat", weightKg: 100 },
        { loggedOn: "2026-10-23", exercise: "Back  Squat", weightKg: 105 },
        { loggedOn: "2026-10-23", exercise: "Bench press", weightKg: 200 },
      ],
      "Back squat"
    );
    expect(points.map(p => [p.weightKg, p.liftKg])).toEqual([
      [81.5, 105],
      [81.2, null],
    ]);
  });

  it("matches exercise names ignoring case and spaces", () => {
    expect(sameExercise(" Back  squat", "back SQUAT")).toBe(true);
    expect(sameExercise("Front squat", "Back squat")).toBe(false);
  });
});
