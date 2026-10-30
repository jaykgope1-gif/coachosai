import { describe, expect, it } from "vitest";
import { parseJsonColumn } from "../drizzle/schema";
import { deriveStatus, weeklySessions } from "./db";

describe("JSON columns", () => {
  it("reads MariaDB text and MySQL parsed values the same way", () => {
    const answers = { energy: 4, sessionsCompleted: 3, sleep: 4, pain: "None", helpRequest: "" };
    expect(parseJsonColumn(JSON.stringify(answers))).toEqual(answers);
    expect(parseJsonColumn(answers)).toEqual(answers);
    expect(parseJsonColumn<unknown[]>("[]")).toEqual([]);
  });
});

describe("weekly adherence", () => {
  const newClient = { daysPerWeek: 3, sessionsPlanned: 3, sessionsCompleted: 0 };

  it("uses the latest check-in's reported sessions against the current days per week", () => {
    expect(weeklySessions(newClient, 3)).toEqual({ planned: 3, completed: 3, adherencePct: 100 });
    expect(weeklySessions(newClient, 1)).toEqual({ planned: 3, completed: 1, adherencePct: 33 });
  });

  it("caps at 100% and falls back to the stored figures before any check-in", () => {
    expect(weeklySessions(newClient, 5).adherencePct).toBe(100);
    expect(weeklySessions({ daysPerWeek: 4, sessionsPlanned: 4, sessionsCompleted: 2 }, null)).toEqual({
      planned: 4,
      completed: 2,
      adherencePct: 50,
    });
  });

  it("lets a client who did every session show as on track", () => {
    const sessions = weeklySessions(newClient, 3);
    const status = deriveStatus({
      lastCheckInAt: new Date(),
      missedCheckIns: 0,
      latestFlag: "ok",
      sessionsPlanned: sessions.planned,
      sessionsCompleted: sessions.completed,
    });
    expect(status.status).toBe("on_track");
  });
});
