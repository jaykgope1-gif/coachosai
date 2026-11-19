import { describe, expect, it } from "vitest";
import { dropOffSignals } from "./dropOff";

const week = (energy: number, sleep: number, sessionsCompleted: number, pain = "") => ({ answers: { energy, sleep, sessionsCompleted, pain, helpRequest: "" } });
const keys = (signals: { key: string }[]) => signals.map(s => s.key);

describe("drop-off signals", () => {
  it("stays quiet for a client doing fine", () => {
    expect(dropOffSignals({ recent: [week(4, 4, 3), week(4, 3, 3), week(3, 4, 3)], sessionsPlanned: 3, daysSinceCheckIn: 2, daysSinceAdded: 40 })).toEqual([]);
  });

  it("spots energy and sleep sliding over three weeks, oldest to newest in the label", () => {
    const signals = dropOffSignals({ recent: [week(2, 2, 3), week(3, 3, 3), week(4, 4, 3)], sessionsPlanned: 3, daysSinceCheckIn: 1, daysSinceAdded: 30 });
    expect(keys(signals)).toEqual(["energy_down", "sleep_down"]);
    expect(signals[0].label).toBe("Energy sliding for 3 weeks (4 → 3 → 2 of 5)");
  });

  it("ignores a one-week dip or a small wobble", () => {
    expect(keys(dropOffSignals({ recent: [week(2, 4, 3), week(4, 4, 3), week(4, 4, 3)], sessionsPlanned: 3, daysSinceCheckIn: 1, daysSinceAdded: 30 }))).not.toContain("energy_down");
    expect(keys(dropOffSignals({ recent: [week(3, 4, 3), week(4, 4, 3), week(4, 4, 3)], sessionsPlanned: 3, daysSinceCheckIn: 1, daysSinceAdded: 30 }))).not.toContain("energy_down");
  });

  it("flags sessions under 70% two weeks running, or steadily dropping", () => {
    const twoLow = dropOffSignals({ recent: [week(4, 4, 2), week(4, 4, 1)], sessionsPlanned: 4, daysSinceCheckIn: 1, daysSinceAdded: 30 });
    expect(twoLow[0]).toEqual({ key: "sessions_slipping", label: "Under 70% of sessions two weeks running (1 then 2 of 4)" });
    const dropping = dropOffSignals({ recent: [week(4, 4, 3), week(4, 4, 4), week(4, 4, 5)], sessionsPlanned: 5, daysSinceCheckIn: 1, daysSinceAdded: 30 });
    expect(dropping[0].label).toBe("Sessions dropping (5 → 4 → 3 of 5)");
  });

  it("notices pain that keeps coming back, but not 'none' or 'all good'", () => {
    expect(keys(dropOffSignals({ recent: [week(4, 4, 3, "knee again"), week(4, 4, 3, "None"), week(4, 4, 3, "sore knee")], sessionsPlanned: 3, daysSinceCheckIn: 1, daysSinceAdded: 30 }))).toEqual(["pain_repeat"]);
    expect(dropOffSignals({ recent: [week(4, 4, 3, "all good"), week(4, 4, 3, "none")], sessionsPlanned: 3, daysSinceCheckIn: 1, daysSinceAdded: 30 })).toEqual([]);
  });

  it("warns when a client goes quiet for a week, or never starts", () => {
    expect(keys(dropOffSignals({ recent: [week(4, 4, 3)], sessionsPlanned: 3, daysSinceCheckIn: 9, daysSinceAdded: 60 }))).toEqual(["quiet"]);
    expect(dropOffSignals({ recent: [], sessionsPlanned: 3, daysSinceCheckIn: null, daysSinceAdded: 6 })).toEqual([{ key: "never_started", label: "No first check-in, 6 days after being added" }]);
    expect(dropOffSignals({ recent: [], sessionsPlanned: 3, daysSinceCheckIn: null, daysSinceAdded: 2 })).toEqual([]);
  });
});
