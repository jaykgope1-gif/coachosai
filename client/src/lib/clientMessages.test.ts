import { describe, expect, it } from "vitest";
import { dueForCheckIn, reminderMessage, startOfWeek, weekKey, welcomeMessage } from "./clientMessages";

describe("welcome message", () => {
  it("greets by first name, comes from the coach, and gives both links on their own lines", () => {
    const text = welcomeMessage({ clientName: "Sipho D.", coachName: "Thandi Nkosi", checkInLink: "https://x/check-in/t", logLink: "https://x/log/t" });
    expect(text.startsWith("Hi Sipho, welcome! 👋 It's Thandi.")).toBe(true);
    expect(text.split("\n")).toContain("https://x/check-in/t");
    expect(text.split("\n")).toContain("https://x/log/t");
    expect(text).toMatch(/don't share them/);
  });
});

describe("reminder message", () => {
  it("is gentler the first time", () => {
    expect(reminderMessage({ clientName: "Lerato M.", checkInLink: "L", firstTime: true })).toBe(
      "Hi Lerato, when you have a minute, here's your first weekly check-in. Five quick questions so I can plan your training:\nL"
    );
    expect(reminderMessage({ clientName: "Sipho", checkInLink: "L", firstTime: false })).toBe("Hi Sipho, quick reminder to do this week's check-in. It takes about a minute:\nL");
  });
});

describe("who is due this week", () => {
  const thursday = new Date(2026, 10, 19, 10, 0); // Thu 19 Nov 2026, local time
  const at = (y: number, m: number, d: number, h = 12) => new Date(y, m, d, h).toISOString();
  it("weeks start on Monday in the coach's time zone", () => {
    expect(weekKey(thursday)).toBe("2026-11-16");
    expect(weekKey(new Date(2026, 10, 16, 0, 5))).toBe("2026-11-16");
    expect(weekKey(new Date(2026, 10, 22, 23, 59))).toBe("2026-11-16");
    expect(startOfWeek(thursday).getDay()).toBe(1);
  });
  it("lists real clients without a check-in since Monday: never first, then longest quiet", () => {
    const due = dueForCheckIn(
      [
        { name: "Done", isSample: false, lastCheckInAt: at(2026, 10, 17) },
        { name: "Last week", isSample: false, lastCheckInAt: at(2026, 10, 13) },
        { name: "Ages ago", isSample: false, lastCheckInAt: at(2026, 10, 1) },
        { name: "Never", isSample: false, lastCheckInAt: null },
        { name: "Sample", isSample: true, lastCheckInAt: null },
        { name: "Sunday night", isSample: false, lastCheckInAt: at(2026, 10, 15, 22) },
      ],
      thursday
    );
    expect(due.map(client => client.name)).toEqual(["Never", "Ages ago", "Last week", "Sunday night"]);
  });
});
