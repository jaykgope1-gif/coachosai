import { describe, expect, it } from "vitest";
import { adherenceLabel, averageAdherence, parseDay, relativeDays, sessionsLabel, shortDate } from "./format";

describe("relativeDays counts calendar days, not 24-hour blocks", () => {
  const morning = new Date(2026, 10, 20, 8, 0); // 20 Nov, 08:00 local

  it("calls a check-in from 9pm last night 'Yesterday'", () => {
    expect(relativeDays(new Date(2026, 10, 19, 21, 0).toISOString(), morning)).toBe("Yesterday");
  });
  it("calls one from 00:30 this morning 'Today'", () => {
    expect(relativeDays(new Date(2026, 10, 20, 0, 30).toISOString(), morning)).toBe("Today");
  });
  it("reads plain dates as that day where the coach is", () => {
    expect(relativeDays("2026-11-20", morning)).toBe("Today");
    expect(relativeDays("2026-11-17", morning)).toBe("3 days ago");
    expect(relativeDays("2026-11-06", morning)).toBe("2 weeks ago");
  });
  it("says Never for no date", () => expect(relativeDays(null, morning)).toBe("Never"));
});

describe("parseDay and shortDate", () => {
  it("never shifts a plain date to the day before", () => {
    const day = parseDay("2026-11-19");
    expect([day.getFullYear(), day.getMonth(), day.getDate()]).toEqual([2026, 10, 19]);
    expect(shortDate("2026-11-19")).toMatch(/19/);
  });
});

describe("new clients show — instead of 0%", () => {
  const fresh = { awaitingFirstCheckIn: true, weeklyAdherence: 0, sessionsCompleted: 0, sessionsPlanned: 3 };
  const regular = { awaitingFirstCheckIn: false, weeklyAdherence: 67, sessionsCompleted: 2, sessionsPlanned: 3 };
  it("labels", () => {
    expect(adherenceLabel(fresh)).toBe("—");
    expect(sessionsLabel(fresh)).toBe("—");
    expect(adherenceLabel(regular)).toBe("67%");
    expect(sessionsLabel(regular)).toBe("2/3");
  });
  it("leaves them out of the average", () => {
    expect(averageAdherence([fresh, regular, { awaitingFirstCheckIn: false, weeklyAdherence: 100 }])).toBe(84);
    expect(averageAdherence([fresh])).toBeNull();
  });
});
